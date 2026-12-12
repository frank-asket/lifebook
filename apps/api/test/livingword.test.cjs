const { test } = require('node:test');
const assert = require('node:assert/strict');
const { LivingWordService, mediaUrl } = require('../dist/livingword/livingword.service');
const { PrismaClient } = require('@prisma/client');

test('media URLs require an approved public HTTPS host with no embedded credentials or query secrets', () => {
  const previous = process.env.LIVINGWORD_MEDIA_HOSTS;
  process.env.LIVINGWORD_MEDIA_HOSTS = 'media.example.invalid,localhost,127.0.0.1,private.internal';
  try {
    assert.equal(mediaUrl('https://media.example.invalid/audio.mp3'), 'https://media.example.invalid/audio.mp3');
    for (const url of ['not-a-url', 'http://media.example.invalid/audio.mp3', 'https://other.example.invalid/audio.mp3', 'https://member:secret@media.example.invalid/a', 'https://media.example.invalid/a?token=synthetic', 'https://media.example.invalid/a#fragment', 'https://media.example.invalid:8443/a', 'https://127.0.0.1/a', 'https://localhost/a', 'https://private.internal/a']) assert.throws(() => mediaUrl(url));
  } finally { if (previous === undefined) delete process.env.LIVINGWORD_MEDIA_HOSTS; else process.env.LIVINGWORD_MEDIA_HOSTS = previous; }
});
const url = process.env.LIFEBOOK_LEARNING_TEST_DATABASE_URL;
test('LivingWord publication enforces editorial roles, rights, transcript, language and public field boundaries', { skip: !url }, async () => {
  const target = new URL(url); assert.equal(target.hostname, '127.0.0.1'); assert.equal(target.pathname, '/lifebook_restore');
  const db = new PrismaClient({ datasources: { db: { url } } }); const prefix = `library-${Date.now()}`;
  const previous = process.env.LIVINGWORD_MEDIA_HOSTS; process.env.LIVINGWORD_MEDIA_HOSTS = 'media.example.invalid';
  const users = {};
  const library = new LivingWordService({ userId: async auth => { if (!auth) throw new Error('Unauthorized'); return users[auth].id; } }); library.db = db;
  try {
    users.member = await db.user.create({ data: { oidcSubject: `${prefix}-member` } });
    users.editor = await db.user.create({ data: { oidcSubject: `${prefix}-editor`, role: 'MODERATOR' } });
    const input = { title: prefix, speaker: 'Synthetic teacher', mediaUrl: 'https://media.example.invalid/teaching.mp3', locale: 'fr', kind: 'audio', attribution: 'Synthetic approved credit', transcript: 'Synthetic accessible transcript', rightsReference: 'private-license-reference', publish: false };
    await assert.rejects(library.save(undefined, undefined, input), /Unauthorized/);
    await assert.rejects(library.save('member', undefined, input), /Only LifeBook editors/);
    await assert.rejects(library.save('editor', undefined, { ...input, transcript: ' ' }), /transcript/);
    const draft = await library.save('editor', undefined, input);
    assert.equal((await library.list('fr', prefix)).total, 0);
    await assert.rejects(library.details(draft.id), /not found/);
    await library.save('editor', draft.id, { ...input, publish: true });
    const list = await library.list('fr', prefix.toUpperCase()); assert.equal(list.total, 1);
    assert.equal(list.items[0].transcript, input.transcript);
    assert.equal(list.items[0].mediaUrl, input.mediaUrl);
    assert.equal((await library.list('en', prefix)).total, 0);
    assert.ok(!JSON.stringify(list).includes(input.rightsReference));
    assert.equal(list.items[0].approvedById, undefined); assert.equal(list.items[0].creatorId, undefined);
    assert.equal((await library.details(draft.id)).title, prefix);
    await db.sermon.update({ where: { id: draft.id }, data: { publishedAt: new Date(Date.now() + 86400000) } });
    assert.equal((await library.list('fr', prefix)).total, 0);
    await assert.rejects(library.details(draft.id), /not found/);
    await library.save('editor', draft.id, { ...input, publish: true });
    process.env.LIVINGWORD_MEDIA_HOSTS = '';
    assert.equal((await library.list('fr', prefix)).total, 0);
    process.env.LIVINGWORD_MEDIA_HOSTS = 'media.example.invalid';
    await assert.rejects(library.unpublish('member', draft.id), /Only LifeBook editors/);
    await library.unpublish('editor', draft.id); assert.equal((await library.list('fr', prefix)).total, 0);
    for (const page of ['0', '-1', '1.5', '10000']) await assert.rejects(library.list('fr', '', page), /Invalid library/);
    await assert.rejects(library.list('fr', 'x'.repeat(81)), /Invalid library/);
    await assert.rejects(library.list('de'), /Invalid library/);
  } finally {
    await db.sermon.deleteMany({ where: { title: { startsWith: prefix } } });
    await db.user.deleteMany({ where: { oidcSubject: { startsWith: prefix } } }); await db.$disconnect();
    if (previous === undefined) delete process.env.LIVINGWORD_MEDIA_HOSTS; else process.env.LIVINGWORD_MEDIA_HOSTS = previous;
  }
});

const { youtubeVideoId } = require('../dist/livingword/youtube');
test('YouTube links resolve to a video ID only from HTTPS YouTube hosts', () => {
  const id = 'dQw4w9WgXcQ';
  for (const link of [`https://www.youtube.com/watch?v=${id}`, `https://youtube.com/watch?v=${id}&t=30s`, `https://m.youtube.com/watch?v=${id}`, `https://youtu.be/${id}`, `https://youtu.be/${id}?si=share`, `https://www.youtube.com/embed/${id}`, `https://www.youtube.com/shorts/${id}`, `https://www.youtube.com/live/${id}`, `https://www.youtube-nocookie.com/embed/${id}`]) assert.equal(youtubeVideoId(link), id, link);
  for (const link of [`http://www.youtube.com/watch?v=${id}`, `https://evil.example/watch?v=${id}`, `https://www.youtube.com.evil.example/watch?v=${id}`, `https://user:pw@www.youtube.com/watch?v=${id}`, `https://www.youtube.com:444/watch?v=${id}`, 'https://www.youtube.com/watch?v=short', 'https://www.youtube.com/channel/UC0000000000000000000000', 'not a url', 42, null]) assert.equal(youtubeVideoId(link), null, String(link));
});

test('YouTube teachings publish only when eligible, hide with their channel, and keep private progress per member', { skip: !url }, async () => {
  const target = new URL(url); assert.equal(target.hostname, '127.0.0.1'); assert.equal(target.pathname, '/lifebook_restore');
  const db = new PrismaClient({ datasources: { db: { url } } }); const prefix = `youtube-${Date.now()}`;
  const channel = 'UC' + 'a'.repeat(22); const otherChannel = 'UC' + 'b'.repeat(22);
  const env = { channels: process.env.YOUTUBE_APPROVED_CHANNEL_IDS, hosts: process.env.LIVINGWORD_MEDIA_HOSTS };
  process.env.YOUTUBE_APPROVED_CHANNEL_IDS = channel; process.env.LIVINGWORD_MEDIA_HOSTS = 'media.example.invalid';
  // Synthetic YouTube: which videos are eligible, and from which channel. No network calls.
  const videos = { aaaaaaaaaaa: channel, bbbbbbbbbbb: otherChannel };
  const eligibility = { calls: 0, eligibleVideo: async id => { eligibility.calls++; return videos[id] && process.env.YOUTUBE_APPROVED_CHANNEL_IDS.split(',').includes(videos[id]) ? { channelId: videos[id] } : null; } };
  const users = {};
  const library = new LivingWordService({ userId: async auth => { if (!auth) throw new Error('Unauthorized'); return users[auth].id; } }, eligibility); library.db = db;
  try {
    users.editor = await db.user.create({ data: { oidcSubject: `${prefix}-editor`, role: 'MODERATOR' } });
    users.a = await db.user.create({ data: { oidcSubject: `${prefix}-a` } });
    users.b = await db.user.create({ data: { oidcSubject: `${prefix}-b` } });
    const input = { title: `${prefix} sermon`, speaker: 'Synthetic preacher', provider: 'youtube', mediaUrl: 'https://youtu.be/aaaaaaaaaaa', locale: 'en', kind: 'video', attribution: 'Synthetic Ministry on YouTube', rightsReference: 'embed-permitted-synthetic', publish: true };
    await assert.rejects(library.save('editor', undefined, { ...input, mediaUrl: 'https://youtu.be/bbbbbbbbbbb' }), /not from an approved channel/);
    await assert.rejects(library.save('editor', undefined, { ...input, mediaUrl: 'https://media.example.invalid/x.mp4' }), /YouTube video link/);
    await assert.rejects(library.save('editor', undefined, { ...input, rightsReference: ' ' }), /rights reference/);
    const saved = await library.save('editor', undefined, input);
    assert.equal(saved.transcript, null, 'YouTube teachings rely on the player captions, not a required transcript');
    assert.equal(saved.externalId, 'aaaaaaaaaaa'); assert.equal(saved.channelId, channel); assert.ok(saved.verifiedAt);
    await assert.rejects(library.save('editor', undefined, { ...input, mediaUrl: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' }), /already in LivingWord/);

    const list = await library.list('en', prefix);
    assert.equal(list.total, 1);
    assert.equal(list.items[0].provider, 'youtube'); assert.equal(list.items[0].youtubeId, 'aaaaaaaaaaa');
    assert.equal(list.items[0].mediaUrl, 'https://www.youtube.com/watch?v=aaaaaaaaaaa');
    assert.ok(!JSON.stringify(list).includes('embed-permitted-synthetic'), 'rights reference stays private');
    assert.equal(list.items[0].channelId, undefined);

    // Progress is private, validated, and completion is never undone by a later position.
    await assert.rejects(library.saveProgress(undefined, saved.id, { positionSeconds: 1 }), /Unauthorized/);
    for (const bad of [-1, 1e9, Number.NaN, '10']) await assert.rejects(library.saveProgress('a', saved.id, { positionSeconds: bad }), /positionSeconds/);
    await assert.rejects(library.saveProgress('a', 'missing-teaching', { positionSeconds: 1 }), /not found/);
    assert.equal(await library.progress('a', saved.id), null);
    let p = await library.saveProgress('a', saved.id, { positionSeconds: 120, durationSeconds: 1800 });
    assert.equal(p.positionSeconds, 120); assert.equal(p.completedAt, null);
    p = await library.saveProgress('a', saved.id, { positionSeconds: 1750.9, durationSeconds: 1800 });
    assert.ok(p.completedAt, 'reaching 95% completes it'); assert.equal(p.positionSeconds, 1750);
    p = await library.saveProgress('a', saved.id, { positionSeconds: 10 });
    assert.ok(p.completedAt, 'rewinding keeps completion'); assert.equal(p.durationSeconds, 1800, 'an omitted duration is kept');
    assert.equal(await library.progress('b', saved.id), null, 'another member sees nothing');
    assert.equal((await library.history('b')).length, 0);
    const history = await library.history('a');
    assert.equal(history.length, 1); assert.equal(history[0].teaching.id, saved.id); assert.equal(history[0].positionSeconds, 10);

    // Removing the channel from the approved list hides the teaching and its history entry at once.
    process.env.YOUTUBE_APPROVED_CHANNEL_IDS = otherChannel;
    assert.equal((await library.list('en', prefix)).total, 0);
    await assert.rejects(library.details(saved.id), /not found/);
    assert.equal((await library.history('a')).length, 0);
    process.env.YOUTUBE_APPROVED_CHANNEL_IDS = channel;

    // A recheck that finds the video ineligible unpublishes it but keeps the member's progress row.
    await assert.rejects(library.recheck('a'), /Only LifeBook editors/);
    videos.aaaaaaaaaaa = otherChannel;
    const result = await library.recheck('editor', saved.id);
    assert.equal(result.unpublished, 1);
    assert.equal((await library.list('en', prefix)).total, 0);
    assert.equal(await db.teachingProgress.count({ where: { userId: users.a.id } }), 1);

    await library.clearProgress('a', saved.id);
    assert.equal(await db.teachingProgress.count({ where: { userId: users.a.id } }), 0);
    // Deleting a member removes their listening history with the account.
    videos.aaaaaaaaaaa = channel; await library.recheck('editor', saved.id); await library.save('editor', saved.id, input);
    await library.saveProgress('b', saved.id, { positionSeconds: 5 });
    await db.user.delete({ where: { id: users.b.id } });
    assert.equal(await db.teachingProgress.count({ where: { sermonId: saved.id } }), 0);
  } finally {
    await db.sermon.deleteMany({ where: { title: { startsWith: prefix } } });
    await db.user.deleteMany({ where: { oidcSubject: { startsWith: prefix } } }); await db.$disconnect();
    for (const [name, value] of [['YOUTUBE_APPROVED_CHANNEL_IDS', env.channels], ['LIVINGWORD_MEDIA_HOSTS', env.hosts]]) if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});
