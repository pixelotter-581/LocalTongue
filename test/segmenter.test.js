import test from 'node:test';
import assert from 'node:assert/strict';
import { FRAME, inventedSpeech, Leveller, Segmenter, soundsOnly, speakingTime, Tongue, toWav } from '../src/shared/segmenter.js';

const frame = () => new Float32Array(FRAME).fill(0.1);
const play = (s, parts) => parts.flatMap(([ms, p]) => Array.from({ length: Math.round(ms / 32) }, () => s.push(frame(), p)).filter(Boolean));

test('cuts at pauses, keeps a little before and after', () => {
  const out = play(new Segmenter(), [[1000, 0.02], [1500, 0.95], [700, 0.02], [2500, 0.9], [900, 0.02]]);
  assert.equal(out.length, 2);
  assert.ok(Math.abs(out[0].ms - 1920) < 120, `${out[0].ms}`);
});

test('a short breath does not split a short line, but ends a long one', () => {
  assert.equal(play(new Segmenter(), [[800, 0.9], [300, 0.05], [800, 0.9], [900, 0.02]]).length, 1);
  assert.equal(play(new Segmenter(), [[7800, 0.9], [300, 0.05], [800, 0.9], [900, 0.02]]).length, 2);
});

test('clicks are not speech, and endless talk is still cut without losing sound', () => {
  assert.equal(play(new Segmenter(), [[500, 0.02], [96, 0.9], [900, 0.02]]).length, 0);
  const out = play(new Segmenter(), [[30_000, 0.9], [900, 0.02]]);
  assert.ok(out.length >= 3 && out.every((o) => o.ms <= 12_100));
  assert.ok(out.reduce((n, o) => n + o.ms, 0) > 30_000);
});

test('writes a valid WAV header', () => {
  const w = toWav(new Float32Array(16000).fill(0.01));
  assert.equal(w.length, 44 + 32000);
  assert.equal(Buffer.from(w.slice(0, 4)).toString(), 'RIFF');
  assert.ok(new DataView(w.buffer).getInt16(44, true) > 3000, 'quiet lines are raised');
});

test('drops what the speech model makes up from noise', () => {
  assert.equal(inventedSpeech('', 1000), true);
  assert.equal(inventedSpeech('la la la la la la la la', 2000), true);
  assert.equal(inventedSpeech('[Music]', 2000), true);
  assert.equal(inventedSpeech('We are too late.', 1300), false);
  assert.equal(inventedSpeech('気をつけて、この先は危険だ。', 2400), false);
});

test('sighs and laughter are not lines, short answers are', () => {
  for (const t of ['Oh.', 'Ah!', 'Uh-huh.', 'Hmm.', 'Ha ha ha!', 'Haha', 'Hehehe.', 'Shh...', 'Mm-hmm.', 'Aaargh!', 'Oh, oh!', 'はあ。', 'ふふ。', 'ハハハ', 'あっ', 'えっ？', 'うわあっ！', 'うーん。', 'おおっ', '啊。', '哈哈哈', '하하하', '흠.']) assert.equal(soundsOnly(t), true, t);
  for (const t of ['Hey!', 'No!', 'So.', 'Hi.', 'He.', 'Who?', 'Hush!', 'Oh, no!', 'Ah, there you are.', 'Aha!', 'Ja.', 'うん。', 'ええ。', 'ああ。', 'はい。', 'ううん。', 'ほら', 'は、はい', '嗯。', '好。', '네.', '응.']) assert.equal(soundsOnly(t), false, t);
});

test('a tiny piece in another script than the lines before is a groan', () => {
  const t = new Tongue();
  assert.equal(t.stray('はい。'), false); // nothing is known yet
  for (const line of ['This blade has a dark past.', 'It has shed much innocent blood.', 'You are lucky.']) assert.equal(t.stray(line), false);
  assert.equal(t.stray('はい。'), true);
  assert.equal(t.stray('No!'), false);
  assert.equal(t.stray('気をつけて、この先は危険だ。'), false); // a whole sentence is really spoken
  const j = new Tongue();
  for (const line of ['この剣には暗い過去がある。', '気をつけて、この先は危険だ。', 'そうか、わかった。']) j.stray(line);
  assert.deepEqual(['了解。', 'うん。', '네.'].map((x) => j.stray(x)), [false, false, true]);
});

test('quiet sound is raised, loud sound is left alone', () => {
  const l = new Leveller(), quiet = new Float32Array(512).fill(0.02);
  let out;
  for (let i = 0; i < 600; i++) out = l.raise(quiet);
  assert.ok(out[0] > 0.3 && out[0] <= 0.41, String(out[0]));
  const loud = new Float32Array(512).fill(0.8);
  assert.equal(l.raise(loud), loud);
});

test('a line has time to be spoken, but not forever', () => {
  const line = "Captain, if the bridge goes, forget the cart and swim for the bank. I'll be right behind you.";
  assert.ok(speakingTime(line) > 8000 && speakingTime(line) < 15000, `${speakingTime(line)}`);
  assert.ok(speakingTime('橋が落ちたら荷車は忘れて岸へ泳げ。') > 5000);
});
