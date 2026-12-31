// Generates the tiny media fixtures the QA harness needs (needs FFmpeg on PATH).
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

function hasFfmpeg() {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true } catch { return false }
}

function ensureMedia(dir) {
  const webm = path.join(dir, 'demo.webm')
  const ts = path.join(dir, 'demo.ts')
  const hls = path.join(dir, 'hls')
  fs.mkdirSync(path.join(dir, 'icons'), { recursive: true })
  fs.mkdirSync(hls, { recursive: true })
  if (!fs.existsSync(webm)) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '40',
      '-c:v', 'libvpx', '-b:v', '400k', '-c:a', 'libvorbis', '-shortest', webm])
  }
  if (!fs.existsSync(ts)) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25', '-t', '40',
      '-c:v', 'libx264', '-preset', 'veryfast', '-g', '50', '-f', 'mpegts', ts])
  }
  if (!fs.existsSync(path.join(hls, 'index.m3u8'))) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', ts, '-c', 'copy', '-f', 'hls', '-hls_time', '5',
      '-hls_list_size', '0', '-hls_segment_filename', path.join(hls, 'seg%d.ts'), path.join(hls, 'index.m3u8')])
  }
  for (let i = 0; i < 4; i++) {
    const icon = path.join(dir, 'icons', 'icon' + i + '.png')
    if (!fs.existsSync(icon)) {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=#1b3a4b:s=300x450', '-frames:v', '1', icon])
    }
  }
  return { dir, webm, ts, hls }
}

module.exports = { ensureMedia, hasFfmpeg }
