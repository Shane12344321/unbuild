// The performance is stored locally. Rendering the film needs no credentials,
// network service or new speech generation. All cues refer to the source MP3.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const rate = 48000;
const pauses = [
  [0, 0.6],
  [9.8, 0.4],
  [12.9, 0.65],
  [24.3, 0.35],
  [28.7, 0.85],
  [38.03, 0.55],
  [44.29, 0.6],
  [57.58, 0.85],
  [59.27, 1.45],
  [64.38, 1.0],
  [67.8, 1.0],
  [71.2, 0.6],
  [73.3, 1.1],
  [76.02, 1.0],
];
// Leave room for the physical moves without altering the pace or pitch of the voice.
export function timeline(seconds) {
  return pauses.reduce((t, [cut, gap]) => t + (cut <= seconds ? gap : 0), seconds);
}
export const cues = [
  [0, 'Unbuild', 'Could this little hand grip stop you from replacing the image sensor?'],
  [4.08, 'Explore', 'This is Unbuild. Pick any of these 24 parts,'],
  [7.52, 'Explore', 'and it finds the shortest way to reach it.'],
  [9.91, 'X-ray', 'Here’s our sensor, buried just behind the shutter.'],
  [13, 'Connections', 'Relate, by Neo4j, turns the camera into a graph.'],
  [17.25, 'Connections', 'Each arrow shows what blocks what.'],
  [19.96, 'Compare routes', 'Coming in through the lens takes ten steps.'],
  [22.45, 'Compare routes', 'From the back, just four.'],
  [24.55, 'Rear route', 'Display, rear plate, processor board, and there’s the sensor.'],
  [28.96, 'Check the plan', 'But do we really need to remove that board?'],
  [31.62, 'Cypher replay', 'Let’s skip it.'],
  [32.69, 'Cypher replay', 'Relate checks each move and catches the mistake at step three.'],
  [36.16, 'Cypher replay', 'The board’s still in the way.'],
  [38.2, 'Change the design', 'Now imagine the rear plate is stuck. Let’s lock it.'],
  [41.66, 'Replan', 'Unbuild finds a new route through the front.'],
  [44.53, 'Hidden dependency', 'Remember that grip? Lock it too, and both routes disappear.'],
  [48.63, 'Hidden dependency', 'The grip holds the front plate.'],
  [50.58, 'Hidden dependency', 'The plate traps the shutter.'],
  [52.41, 'Hidden dependency', 'And the shutter blocks the sensor.'],
  [54.7, 'Recovery', 'Free just the grip, and we’re back in business.'],
  [57.77, 'Front route', 'Off comes the lens.'],
  [59.51, 'Front route', 'Once the grip and the plate are clear, the shutter slides out.'],
  [62.96, 'Front route', 'There’s our sensor.'],
  [64.54, 'Service guide', 'Unbuild draws a service guide from those exact moves.'],
  [68.03, 'Service guide', 'Reverse it for reassembly, or save a copy offline.'],
  [71.36, 'Reassembly', 'All ten parts go back in.'],
  [73.48, 'Reassembly', 'And that rear plate? We never touched it.'],
  [76.21, 'Unbuild', 'Try it yourself. Even the graph runs right in your browser.'],
];

export function mixNarration(work, seconds, output) {
  const ff = (args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args]);
  const raw = work + '/voice.f32';
  ff(['-i', 'scripts/audio/unbuild-george.mp3', '-ar', String(rate), '-ac', '1', '-f', 'f32le', raw]);
  const pcm = readFileSync(raw);
  const pieces = [];
  let start = 0;
  for (const [cut, duration] of pauses) {
    const end = 4 * Math.round(rate * cut);
    pieces.push(pcm.subarray(start, end), Buffer.alloc(4 * Math.round(rate * duration)));
    start = end;
  }
  pieces.push(pcm.subarray(start));
  writeFileSync(raw, Buffer.concat(pieces));
  // Mono narration is centered. Keep a quiet stereo bed and headroom for the
  // click transients. The final limiter compensates its own lookahead latency.
  const mix = [
    '[2:a]highpass=f=65,pan=stereo|c0=c0|c1=c0,volume=4.5dB[voice]',
    '[1:a]volume=-11dB[music]',
    '[voice][music]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.79:level=0:latency=1[out]',
  ].join(';');
  ff([
    '-i',
    work + '/picture.mp4',
    '-i',
    work + '/score.wav',
    '-f',
    'f32le',
    '-ar',
    String(rate),
    '-ac',
    '1',
    '-i',
    raw,
    '-filter_complex',
    mix,
    '-map',
    '0:v',
    '-map',
    '[out]',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '224k',
    '-t',
    String(seconds),
    '-metadata',
    'title=UNBUILD — How do you reach the image sensor?',
    '-movflags',
    '+faststart',
    output,
  ]);
}

// Standalone closed captions for video players. The picture already includes open captions.
export function subtitles() {
  const stamp = (seconds) =>
    new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace('.', ',');
  return cues
    .map(([start, , text], i) => {
      const end = cues[i + 1]?.[0] ?? 79.74;
      return [i + 1, stamp(timeline(start)) + ' --> ' + stamp(timeline(end)), text, ''].join('\n');
    })
    .join('\n');
}
