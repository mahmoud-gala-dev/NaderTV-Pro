// QA harness: fake Xtream provider + static host for the Tizen widget.
// No real subscription is used; every response is a fixture.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const b64 = s => Buffer.from(s, 'utf8').toString('base64')

const liveCats = [
  { category_id: '1', category_name: 'أخبار' },
  { category_id: '2', category_name: 'رياضة' },
  { category_id: '3', category_name: 'أطفال' },
  { category_id: '4', category_name: 'ترفيه وأفلام' },
  { category_id: '5', category_name: 'وثائقي' },
]
const liveNames = [
  ['أخبار ٢٤', '1'], ['الجزيرة', '1'], ['BBC Arabic', '1'], ['Sky News', '1'],
  ['beIN Sports 1', '2'], ['beIN Sports 2', '2'], ['MBC Action', '2'],
  ['قناة الأطفال', '3'], ['Cartoon Network', '3'], ['طيور الجنة', '3'],
  ['MBC 2', '4'], ['Rotana Cinema', '4'], ['قناة الأفلام', '4'],
  ['National Geographic', '5'], ['Discovery', '5'], ['Nat Geo Wild', '5'],
  ['قناة طويلة جدا لاختبار اقتطاع العنوان على الشاشة الصغيرة', '4'],
]
const liveStreams = liveNames.map(([name, cat], i) => ({
  num: i + 1, name, stream_type: 'live', stream_id: i + 1, stream_icon: `/icons/icon${i % 4}.png`,
  epg_channel_id: 'ch' + (i + 1), added: '1700000000', category_id: cat, custom_sid: '', tv_archive: 1,
  direct_source: '', tv_archive_duration: 7,
}))
const vodCats = [{ category_id: '10', category_name: 'أفلام عربية' }, { category_id: '11', category_name: 'أفلام أجنبية' }]
const vodStreams = Array.from({ length: 9 }, (_, i) => ({
  num: i + 1, name: ['فيلم القاهرة ٣٠', 'Interstellar', 'The Batman', 'كازابلانكا', 'Inception', 'Dune', 'الفيل الأزرق', 'Oppenheimer', 'رسالة من تحت الماء'][i],
  stream_type: 'movie', stream_id: 101 + i, stream_icon: `/icons/icon${i % 4}.png`, rating: (7 + (i % 3)) + '.4',
  rating_5based: 3.7, added: '1700000000', category_id: i % 2 ? '11' : '10', container_extension: 'mkv',
  custom_sid: '', direct_source: '',
}))
const seriesCats = [{ category_id: '20', category_name: 'مسلسلات عربية' }, { category_id: '21', category_name: 'مسلسلات أجنبية' }]
const seriesList = Array.from({ length: 6 }, (_, i) => ({
  num: i + 1, name: ['مسلسل الاختيار', 'Breaking Bad', 'مسلسل ما وراء الطبيعة', 'The Crown', 'مسلسل جراند أوتيل', 'Dark'][i],
  series_id: 201 + i, cover: `/icons/icon${i % 4}.png`, plot: 'وصف تجريبي.', cast: '', director: '',
  genre: 'Drama', releaseDate: '2020-01-01', last_modified: '1700000000', rating: '8.2', rating_5based: 4.1,
  backdrop_path: [], youtube_trailer: '', episode_run_time: '45', category_id: i % 2 ? '21' : '20',
}))

function seriesInfo(id) {
  const episodes = {}
  for (const season of [1, 2]) {
    episodes[season] = Array.from({ length: 4 }, (_, i) => ({
      id: Number(id) * 100 + season * 10 + i, episode_num: i + 1, title: 'حلقة ' + (i + 1),
      container_extension: 'mp4', info: { plot: 'حلقة تجريبية' }, custom_sid: '', added: '1700000000',
      season, direct_source: '',
    }))
  }
  return { seasons: [], info: { name: 'series ' + id, cover: '/icons/icon1.png' }, episodes }
}

function epg(streamId) {
  const now = Date.now()
  return Array.from({ length: 8 }, (_, i) => ({
    id: i, epg_id: streamId, title: b64('برنامج ' + (i + 1) + ' على القناة'), lang: 'ar',
    start: new Date(now + i * 3600e3).toISOString().slice(0, 19).replace('T', ' '),
    end: new Date(now + (i + 1) * 3600e3).toISOString().slice(0, 19).replace('T', ' '),
    description: b64('وصف الحلقة'), channel_id: 'ch' + streamId, start_timestamp: String((now + i * 3600e3) / 1000),
    stop_timestamp: String((now + (i + 1) * 3600e3) / 1000), now_playing: i === 0 ? 1 : 0, has_archive: 1,
  }))
}

function archive(streamId) {
  const now = Date.now()
  return Array.from({ length: 4 }, (_, i) => {
    const start = now - (i + 2) * 7200e3
    const stop = start + 3600e3
    return {
      id: i, epg_id: streamId, title: b64('برنامج مؤرشف ' + (i + 1)), lang: 'ar',
      start: new Date(start).toISOString().slice(0, 19).replace('T', ' '),
      end: new Date(stop).toISOString().slice(0, 19).replace('T', ' '),
      description: b64('وصف'), channel_id: 'ch' + streamId, start_timestamp: String(start / 1000),
      stop_timestamp: String(stop / 1000), now_playing: 0, has_archive: i === 3 ? 0 : 1,
    }
  })
}

let streamCount = 0
let failApi = false
function bigStreams(n) {
  const cats = ['1', '2', '3', '4', '5']
  return Array.from({ length: n }, (_, i) => ({
    num: i + 1, name: 'قناة رقم ' + (i + 1) + ' ' + ['أخبار', 'رياضة', 'أطفال', 'ترفيه', 'وثائقي'][i % 5],
    stream_type: 'live', stream_id: 1000 + i, stream_icon: '', epg_channel_id: 'ch' + i,
    added: '1700000000', category_id: cats[i % 5], custom_sid: '', tv_archive: 0, direct_source: '', tv_archive_duration: 0,
  }))
}

function userInfo(params) {
  const user = params.get('username')
  const ok = (user === 'tester' || user === 'big') && Boolean(params.get('password'))
  return {
    user_info: {
      username: params.get('username') || '', password: '', message: ok ? 'Welcome' : 'Invalid',
      auth: ok ? 1 : 0, status: ok ? 'Active' : 'Disabled',
      exp_date: String(Math.floor((Date.now() + 25 * 86400e3) / 1000)), is_trial: '0',
      active_cons: '1', created_at: String(Math.floor(Date.now() / 1000) - 86400),
      max_connections: '2', allowed_output_formats: ['m3u8', 'ts'],
    },
    server_info: { url: 'mock.local', port: '80', https_port: '443', server_protocol: 'http', timezone: 'Africa/Cairo' },
  }
}

function apiAction(action, params) {
  switch (action) {
    case 'get_live_categories': return liveCats
    case 'get_live_streams': return params.get('username') === 'big' ? bigStreams(5000) : liveStreams
    case 'get_vod_categories': return vodCats
    case 'get_vod_streams': return vodStreams
    case 'get_series_categories': return seriesCats
    case 'get_series': return seriesList
    case 'get_series_info': return seriesInfo(params.get('series_id'))
    case 'get_short_epg': return { epg_listings: epg(params.get('stream_id')) }
    case 'get_simple_data_table': return { epg_listings: archive(params.get('stream_id')) }
    case 'get_vod_info': return { info: { name: 'mock' }, movie_data: {} }
    default: return []
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.webm': 'video/webm', '.mp4': 'video/mp4', '.ts': 'video/mp2t',
  '.m3u8': 'application/vnd.apple.mpegurl',
}

function sendFile(res, file, range) {
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end('not found') }
  const stat = fs.statSync(file)
  const head = { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' }
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range)
    const start = m[1] ? Number(m[1]) : 0
    const end = m[2] ? Number(m[2]) : stat.size - 1
    res.writeHead(206, { ...head, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 })
    return fs.createReadStream(file, { start, end }).pipe(res)
  }
  res.writeHead(200, { ...head, 'Accept-Ranges': 'bytes', 'Content-Length': stat.size })
  fs.createReadStream(file).pipe(res)
}

function mockServer(mediaDir) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://mock.local')
    res.setHeader('Access-Control-Allow-Origin', '*')
    if (url.pathname === '/control') { streamCount = Number(url.searchParams.get('streams') || 0); failApi = url.searchParams.get('fail') === '1'; return res.end(String(streamCount)) }
    if (url.pathname === '/dupes.m3u') {
      const host = req.headers.host
      res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl', 'Access-Control-Allow-Origin': '*' })
      return res.end(['#EXTM3U',
        '#EXTINF:-1 group-title="مكرر",قناة مكررة أ', `http://${host}/media/demo.webm?same=1`,
        '#EXTINF:-1 group-title="مكرر",قناة مكررة ب', `http://${host}/media/demo.webm?same=1`,
        `http://${host}/media/demo.webm?same=1`,
      ].join('\n'))
    }
    if (url.pathname === '/empty.m3u') { res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl', 'Access-Control-Allow-Origin': '*' }); return res.end('#EXTM3U\n') }
    if (url.pathname === '/player_api.php') {
      if (failApi) { res.writeHead(500, { 'Access-Control-Allow-Origin': '*' }); return res.end('boom') }
      const action = url.searchParams.get('action')
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
      return res.end(JSON.stringify(action ? apiAction(action, url.searchParams) : userInfo(url.searchParams)))
    }
    if (/^\/(live|movie|series)\/[^/]+\/[^/]+\/seg\d+\.ts$/.test(url.pathname)) return sendFile(res, path.join(mediaDir, 'hls', path.basename(url.pathname)), req.headers.range)
    const stream = /^\/(live|movie|series)\/([^/]+)\/([^/]+)\/(\d+)\.(m3u8|ts|mkv|mp4)$/.exec(url.pathname)
    if (stream) {
      if (stream[5] === 'm3u8') {
        res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Access-Control-Allow-Origin': '*' })
        return res.end(fs.readFileSync(path.join(mediaDir, 'hls', 'index.m3u8'), 'utf8'))
      }
      return sendFile(res, path.join(mediaDir, 'demo.ts'), req.headers.range)
    }
    if (/^\/timeshift\/[^/]+\/[^/]+\/\d+\/[^/]+\/\d+\.ts$/.test(url.pathname)) return sendFile(res, path.join(mediaDir, 'demo.ts'), req.headers.range)
    if (url.pathname.startsWith('/media/')) return sendFile(res, path.join(mediaDir, path.basename(url.pathname)), req.headers.range)
    if (url.pathname.startsWith('/hls/') || url.pathname.startsWith('/icons/')) {
      return sendFile(res, path.join(mediaDir, url.pathname.replace(/^\//, '')), req.headers.range)
    }
    if (url.pathname === '/playlist.m3u') {
      const host = req.headers.host
      const body = ['#EXTM3U',
        '#EXTINF:-1 group-title="قنوات الويب",قناة ويب ١', `http://${host}/media/demo.webm?ch=1`,
        '#EXTINF:-1 group-title="قنوات الويب",Web Channel 2', `http://${host}/media/demo.webm?ch=2`,
        '#EXTINF:-1 group-title="قنوات الويب",قناة ويب ٣', `http://${host}/media/demo.webm?ch=3`,
        '#EXTINF:-1 group-title="قنوات الويب",قناة ويب ٤', `http://${host}/media/demo.webm?ch=4`,
      ].join('\n')
      res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl', 'Access-Control-Allow-Origin': '*' })
      return res.end(body)
    }
    res.writeHead(404); res.end('not found')
  })
}

function widgetServer(widgetDir) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://tv.local')
    let file = path.join(widgetDir, decodeURIComponent(url.pathname))
    if (url.pathname === '/') file = path.join(widgetDir, 'index.html')
    if (!file.startsWith(widgetDir)) { res.writeHead(403); return res.end() }
    sendFile(res, file, req.headers.range)
  })
}

module.exports = { mockServer, widgetServer, fixtures: { liveStreams, vodStreams, seriesList } }
