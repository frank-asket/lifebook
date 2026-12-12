import { database } from '../common/database';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { isIP } from 'node:net';
import { Prisma } from '@prisma/client';
import { BibleReadingService } from '../bible-reading/bible-reading.service';
import { TeachingDiscoveryService } from '../editorial/teaching-discovery.service';
import { approvedYoutubeChannels, youtubeVideoId, youtubeWatchUrl } from './youtube';

function mediaHosts() {
  return (process.env.LIVINGWORD_MEDIA_HOSTS || '').split(',').map(value => value.trim().toLowerCase()).filter(host => host.includes('.') && !isIP(host) && !/(^|\.)(localhost|local|internal)$/.test(host) && /^[a-z0-9.-]+$/.test(host));
}
export function mediaUrl(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { throw new BadRequestException('Invalid media URL'); }
  const hosts = mediaHosts();
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search || url.port || !hosts.includes(url.hostname.toLowerCase())) throw new BadRequestException('Media must use an approved HTTPS host without credentials, query, custom port or fragment');
  return url.toString();
}
const select = { id: true, title: true, description: true, mediaKey: true, kind: true, locale: true, speaker: true, attribution: true, transcript: true, publishedAt: true, provider: true, externalId: true } as const;
type Row = Prisma.SermonGetPayload<{ select: typeof select }>;

/**
 * Teachings anyone may see: approved, published and credited, with a rights reference, and either
 * a transcribed direct file on an approved host, or a verified YouTube video from a still-approved channel.
 */
export const approvedTeachings = (): Prisma.SermonWhereInput => {
  const hosts = mediaHosts();
  const channels = approvedYoutubeChannels();
  const direct: Prisma.SermonWhereInput = { provider: 'direct', transcript: { not: null }, kind: { in: ['audio', 'video'] },
    ...(hosts.length ? { OR: hosts.map(host => ({ mediaKey: { startsWith: `https://${host}/` } })) } : { id: { in: [] } }) };
  const youtube: Prisma.SermonWhereInput = { provider: 'youtube', kind: 'video', externalId: { not: null }, verifiedAt: { not: null }, channelId: { in: channels } };
  return { approvedAt: { not: null }, publishedAt: { lte: new Date() }, rightsReference: { not: null }, attribution: { not: null }, OR: [direct, ...(channels.length ? [youtube] : [])] };
};

export type TeachingInput = { title: string; description?: string; provider?: string; mediaUrl: string; locale: string; kind: string; speaker: string; attribution: string; transcript?: string; rightsReference: string; publish: boolean };
export type ProgressInput = { positionSeconds: unknown; durationSeconds?: unknown; completed?: unknown };
const MAX_SECONDS = 24 * 60 * 60;
const seconds = (value: unknown, name: string) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_SECONDS) throw new BadRequestException(`${name} must be between 0 and ${MAX_SECONDS} seconds`);
  return Math.floor(value);
};

@Injectable()
export class LivingWordService implements OnModuleDestroy {
  private readonly db = database;
  constructor(private readonly identity: BibleReadingService, private readonly youtube: TeachingDiscoveryService) {}
  async onModuleDestroy() { /* The root Database provider owns the shared pool lifecycle. */ }

  private present(row: Row) {
    const { mediaKey, externalId, provider, ...rest } = row;
    if (provider === 'youtube' && externalId) return { ...rest, provider: 'youtube' as const, youtubeId: externalId, mediaUrl: youtubeWatchUrl(externalId), transcript: rest.transcript ?? null };
    return { ...rest, provider: 'direct' as const, youtubeId: null, mediaUrl: mediaUrl(mediaKey) };
  }
  async list(locale = 'en', q = '', pageInput = '1') {
    if (typeof locale !== 'string' || typeof q !== 'string' || typeof pageInput !== 'string' || !['en', 'fr'].includes(locale) || q.length > 80 || !/^[1-9][0-9]{0,3}$/.test(pageInput)) throw new BadRequestException('Invalid library filters');
    const page = Number(pageInput); const pageSize = 20;
    const where: Prisma.SermonWhereInput = { AND: [approvedTeachings(), { locale }, ...(q.trim() ? [{ OR: [{ title: { contains: q.trim(), mode: 'insensitive' as const } }, { description: { contains: q.trim(), mode: 'insensitive' as const } }, { speaker: { contains: q.trim(), mode: 'insensitive' as const } }] }] : [])] };
    const [rows, total] = await this.db.$transaction([this.db.sermon.findMany({ where, select, orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }], take: pageSize, skip: (page - 1) * pageSize }), this.db.sermon.count({ where })]);
    return { items: rows.map(row => this.present(row)), total, page, pageSize };
  }
  async details(id: string) {
    const row = await this.db.sermon.findFirst({ where: { AND: [approvedTeachings(), { id }] }, select });
    if (!row) throw new NotFoundException('Teaching not found');
    return this.present(row);
  }

  private async editor(auth?: string) {
    const id = await this.identity.userId(auth);
    const user = await this.db.user.findUnique({ where: { id }, select: { role: true } });
    if (!user || !['MODERATOR', 'ADMIN'].includes(user.role)) throw new ForbiddenException('Only LifeBook editors can publish teachings');
    return id;
  }
  async drafts(auth?: string) {
    await this.editor(auth);
    return this.db.sermon.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
  }
  async save(auth: string | undefined, id: string | undefined, input: TeachingInput) {
    const editorId = await this.editor(auth);
    const provider = input.provider === 'youtube' ? 'youtube' : 'direct';
    const required = [input.title, input.speaker, input.attribution, input.rightsReference, ...(provider === 'direct' ? [input.transcript ?? ''] : [])];
    if (required.some(value => typeof value !== 'string' || !value.trim())) throw new BadRequestException(provider === 'direct' ? 'Title, speaker, attribution, transcript and rights reference are required' : 'Title, speaker, attribution and rights reference are required');
    let media: { mediaKey: string; kind: string; externalId: string | null; channelId: string | null; verifiedAt: Date | null };
    if (provider === 'youtube') {
      const videoId = youtubeVideoId(input.mediaUrl);
      if (!videoId) throw new BadRequestException('Enter a YouTube video link (youtube.com/watch?v=… or youtu.be/…)');
      const eligible = await this.youtube.eligibleVideo(videoId);
      if (!eligible) throw new BadRequestException('This video is not from an approved channel, or it is private, unprocessed, age-restricted or does not allow embedding');
      media = { mediaKey: youtubeWatchUrl(videoId), kind: 'video', externalId: videoId, channelId: eligible.channelId, verifiedAt: new Date() };
    } else {
      if (!['audio', 'video'].includes(input.kind)) throw new BadRequestException('Choose audio or video');
      media = { mediaKey: mediaUrl(input.mediaUrl), kind: input.kind, externalId: null, channelId: null, verifiedAt: null };
    }
    const now = new Date();
    const data = { title: input.title.trim(), description: input.description?.trim() || null, locale: input.locale, provider, ...media, speaker: input.speaker.trim(), attribution: input.attribution.trim(), transcript: input.transcript?.trim() || null, rightsReference: input.rightsReference.trim(), approvedAt: input.publish ? now : null, approvedById: input.publish ? editorId : null, publishedAt: input.publish ? now : null };
    try {
      if (!id) return await this.db.sermon.create({ data: { ...data, creatorId: editorId } });
      if (!await this.db.sermon.findUnique({ where: { id }, select: { id: true } })) throw new NotFoundException('Teaching not found');
      return await this.db.sermon.update({ where: { id }, data });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException('This YouTube video is already in LivingWord. Edit the existing teaching instead.');
      throw error;
    }
  }
  async unpublish(auth: string | undefined, id: string) {
    await this.editor(auth);
    const row = await this.db.sermon.updateMany({ where: { id }, data: { approvedAt: null, approvedById: null, publishedAt: null } });
    if (!row.count) throw new NotFoundException('Teaching not found');
    return { unpublished: true };
  }
  /**
   * Re-check published YouTube teachings (one, or all when id is omitted). A video that is no longer
   * eligible is unpublished, not deleted, so members' history stays and an editor can review it.
   */
  async recheck(auth: string | undefined, id?: string) {
    await this.editor(auth);
    const rows = await this.db.sermon.findMany({ where: { provider: 'youtube', externalId: { not: null }, ...(id ? { id } : { approvedAt: { not: null } }) }, select: { id: true, externalId: true }, take: 200 });
    if (id && !rows.length) throw new NotFoundException('YouTube teaching not found');
    const results: { id: string; eligible: boolean }[] = [];
    for (const row of rows) {
      const eligible = await this.youtube.eligibleVideo(row.externalId as string);
      await this.db.sermon.update({ where: { id: row.id }, data: eligible ? { verifiedAt: new Date(), channelId: eligible.channelId } : { verifiedAt: null, approvedAt: null, approvedById: null, publishedAt: null } });
      results.push({ id: row.id, eligible: !!eligible });
    }
    return { checked: results.length, unpublished: results.filter(r => !r.eligible).length, results };
  }

  // ---------- Private listening progress ----------
  private async visibleTeaching(id: string) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new NotFoundException('Teaching not found');
    const row = await this.db.sermon.findFirst({ where: { AND: [approvedTeachings(), { id }] }, select: { id: true } });
    if (!row) throw new NotFoundException('Teaching not found');
  }
  private progressView(row: { sermonId: string; positionSeconds: number; durationSeconds: number | null; completedAt: Date | null; updatedAt: Date }) {
    return { teachingId: row.sermonId, positionSeconds: row.positionSeconds, durationSeconds: row.durationSeconds, completedAt: row.completedAt, updatedAt: row.updatedAt };
  }
  async progress(auth: string | undefined, id: string) {
    const userId = await this.identity.userId(auth);
    await this.visibleTeaching(id);
    const row = await this.db.teachingProgress.findUnique({ where: { userId_sermonId: { userId, sermonId: id } } });
    return row ? this.progressView(row) : null;
  }
  /** Saves where the member is. Completion is set explicitly or at 95% of a known duration, and is never undone by a later position. */
  async saveProgress(auth: string | undefined, id: string, input: ProgressInput) {
    const userId = await this.identity.userId(auth);
    if (!input || typeof input !== 'object') throw new BadRequestException('Invalid progress');
    const positionSeconds = seconds(input.positionSeconds, 'positionSeconds');
    const durationSeconds = input.durationSeconds === undefined || input.durationSeconds === null ? null : seconds(input.durationSeconds, 'durationSeconds');
    if (input.completed !== undefined && typeof input.completed !== 'boolean') throw new BadRequestException('completed must be true or false');
    await this.visibleTeaching(id);
    const finished = input.completed === true || (!!durationSeconds && positionSeconds >= durationSeconds * 0.95);
    const key = { userId_sermonId: { userId, sermonId: id } };
    const existing = await this.db.teachingProgress.findUnique({ where: key, select: { completedAt: true } });
    const completedAt = existing?.completedAt ?? (finished ? new Date() : null);
    const row = await this.db.teachingProgress.upsert({ where: key, create: { userId, sermonId: id, positionSeconds, durationSeconds, completedAt }, update: { positionSeconds, ...(durationSeconds !== null ? { durationSeconds } : {}), completedAt } });
    return this.progressView(row);
  }
  async clearProgress(auth: string | undefined, id: string) {
    const userId = await this.identity.userId(auth);
    await this.db.teachingProgress.deleteMany({ where: { userId, sermonId: typeof id === 'string' ? id : '' } });
    return { cleared: true };
  }
  /** Recently played teachings that are still visible, newest first. */
  async history(auth: string | undefined) {
    const userId = await this.identity.userId(auth);
    const rows = await this.db.teachingProgress.findMany({ where: { userId, sermon: approvedTeachings() }, orderBy: { updatedAt: 'desc' }, take: 20, include: { sermon: { select } } });
    return rows.map(row => ({ ...this.progressView(row), teaching: this.present(row.sermon) }));
  }
}
