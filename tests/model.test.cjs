'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const vm = require('node:vm')

function source(file) {
  return readFileSync(join(__dirname, '..', 'web', file), 'utf8')
}

// Load the actual browser scripts in a new workspace for each test. Only the
// file-download boundary is replaced, so no browser, disk output or server is used.
function workspace() {
  let sequence = 0
  const context = vm.createContext({
    crypto: { randomUUID: () => `id-${++sequence}` },
    structuredClone, Blob, File: require('node:buffer').File,
    flushSave: async()=>true,
    readSheet: async sheet=>sheet,
    deliverFile(file) {context.output={blob:file,name:file.name}},
    forceLocal:false,
    data: { boards: [] },
    URL: { createObjectURL: blob => blob, revokeObjectURL() {} },
    setTimeout: fn => fn(),
    download(blob, name) { context.output = { blob, name } },
    toast() {}
  })
  for (const file of ['model.js', 'cards.js', 'conditions.js', 'features.js']) {
    vm.runInContext(source(file), context, { filename: file })
  }
  // app.js also boots the DOM. Run just the export entry point and escaping
  // helper here, keeping the format and chart labels coupled to production.
  const vault = source('vault.js')
  vm.runInContext(vault.slice(vault.indexOf('function handlesFor'),vault.indexOf('let archiveTimer')),context)
  const app = source('app.js')
  const exporter = app.match(/^function exportData\(\)\s*\{[\s\S]*?^\}/m)
  const escape = app.match(/^const esc=.*$/m)
  assert.ok(exporter && escape, 'Check the exportData and esc entry points in web/app.js')
  vm.runInContext(`${escape[0]}\n${exporter[0]}`, context, { filename: 'app.js' })
  context.b = context.fresh()
  context.data.boards.push(context.b)
  context.lookup = vm.runInContext('lookup', context)
  context.here = id => context.lookup(context.b, id)
  context.add = (type, values = {}) => {
    const n = Object.assign(context.make(type, 0, 0), values)
    context.b.items.push(n)
    return n
  }
  return context
}

async function backup(app) {
  await app.exportData()
  const { blob, name } = app.output
  assert.equal(blob.type, 'application/json')
  assert.match(name, /\.json$/)
  const document = JSON.parse(await blob.text())
  assert.equal(document.app, 'diejing')
  assert.equal(document.version, 1)
  return document
}

test('weighted goals recompute nested tasks and require every condition', () => {
  const app = workspace()
  const list = app.add('list', { rows: [app.row(), app.row()] })
  list.rows[0].done = true
  const goal = app.add('goal')
  assert.equal(app.metrics(app.b, goal).complete, false)
  goal.rows.push(
    { ...app.row(), weight: 2, done: true },
    { ...app.row('number'), weight: 2, now: 2, total: 8 },
    { ...app.row('ref'), weight: 4, ref: list.id }
  )
  const early = app.metrics(app.b, goal)
  assert.equal(early.value, 0.5625)
  assert.equal(early.count, 1)
  assert.equal(early.left, 2)
  assert.equal(early.complete, false)
  goal.rows[1].now = 12
  assert.equal(app.metrics(app.b, goal).value, 0.75)
  list.rows[1].done = true
  const done = app.metrics(app.b, goal)
  assert.equal(done.value, 1)
  assert.equal(done.complete, true)
  assert.equal(done.left, 0)
  goal.rows[1].total = 0
  assert.equal(app.metrics(app.b, goal).complete, false)
})

function linkedWorkspace() {
  const app = workspace()
  const group = app.add('group')
  const box = app.add('module', { parent: group.id })
  const goal = app.add('goal', { box: box.id, openInBox: true })
  const list = app.add('list', { rows: [{ ...app.row(), done: true }] })
  const meter = app.add('progress', { progress: 30, memo: 'm-1' })
  app.addConditionCard(goal, list)
  app.addConditionCard(goal, meter)
  const bars = app.add('bars')
  app.setChartSource(bars, 0, meter)
  app.b.edges.push({ a: goal.id, b: bars.id, line: { direction: 'both', route: 'curve', width: 4 } })
  app.b.marks.push({ owner: bars.id, kind: 'pen', pts: [[0, 0, 0], [1, 1, 1]] })
  return app
}

function verifyLinks(app, copy) {
  const [group, box, goal, list, meter, bars] = copy.items
  const ids = new Set([copy.id, ...copy.items.map(item => item.id)])
  assert.equal(ids.size, copy.items.length + 1)
  assert.ok(!ids.has(app.b.id) && app.b.items.every(n => !ids.has(n.id)))
  assert.equal(box.parent, group.id)
  assert.equal(goal.box, box.id)
  assert.equal(goal.openInBox, true)
  assert.equal(goal.rows[0].ref, list.id)
  assert.equal(goal.rows[0].cardId, list.id)
  assert.equal(list.conditionOf, goal.id)
  assert.equal(goal.rows[1].cardId, meter.id)
  assert.equal(meter.conditionOf, goal.id)
  assert.equal(bars.chartLinks[0], meter.id)
  assert.equal(copy.edges[0].a, goal.id)
  assert.equal(copy.edges[0].b, bars.id)
  assert.equal(copy.edges[0].line.direction, 'both')
  assert.equal(copy.marks[0].owner, bars.id)
  assert.equal(app.metrics(copy, goal).value, 0.65)
}

test('clone remaps every internal id and never shares mutable chart or row data', () => {
  const app = linkedWorkspace()
  const original = JSON.stringify(app.b)
  const copy = app.cloneBoard(app.b)
  verifyLinks(app, copy)
  copy.items[5].cells[0][1] = '44'
  copy.items[5].chartLinks[0] = ''
  copy.items[2].rows[1].now = 44
  copy.marks[0].pts[0][0] = 3
  copy.edges[0].line.width = 7
  assert.equal(JSON.stringify(app.b), original)
})

test('export and repeated import preserve references across multiple boards without collisions', async () => {
  const app = linkedWorkspace()
  app.data.boards.push(app.fresh())
  const payload = await backup(app)
  const [restored, second] = app.imported(payload)
  verifyLinks(app, restored)
  assert.equal(second.items.length, 0)
  assert.notEqual(second.id, app.data.boards[1].id)
  const [again] = app.imported(payload)
  assert.notEqual(restored.id, again.id)
  assert.ok(restored.items.every(n => !app.lookup(again, n.id)))
  app.b = restored
  const [, , goal, , meter, bars] = restored.items
  Object.assign(goal.rows[1], { now: 27, total: 40, weight: 3 })
  app.syncConditions()
  assert.equal(meter.memo, 'm-1')
  assert.equal(meter.conditionWeight, 3)
  assert.equal(meter.progress, 67.5)
  assert.equal(app.chartRows(bars)[0][1], '67.5')
})

test('bar and pie values follow a shared progress card, then freeze on unlink', () => {
  const app = workspace()
  const meter = app.add('progress', { title: 'x-1', progress: 32 })
  const bars = app.add('bars')
  const pie = app.add('pie')
  for (const chart of [bars, pie]) {
    assert.equal(app.setChartSource(chart, 0, meter), true)
    assert.equal(app.chartRows(chart)[0][0], meter.title)
    assert.equal(app.plot(chart).sum, 32)
  }
  meter.progress = 75
  assert.equal(app.plot(pie).percentages[0], '75%')
  assert.equal(app.plot(bars).values[0], 75)
  app.setChartSource(bars, 0, null)
  meter.progress = 25
  assert.equal(app.chartRows(bars)[0][1], '75')
  assert.equal(app.chartRows(pie)[0][1], '25')
  pie.cells.push(['x-2', '75'])
  assert.deepEqual(Array.from(app.plot(pie).percentages), ['25%', '75%'])
  app.unbindProgress(meter.id)
  assert.equal(pie.chartLinks[0], '')
  assert.equal(pie.cells[0][1], '25')
})

test('table contents, text, styling, binary payloads and 3D state round trip', async () => {
  const app = workspace()
  const table = app.add('table')
  assert.ok(app.changeCells(table, 5, 3))
  table.cells[4][2] = '012.00'
  assert.equal(app.changeCells(table, 5001, 3), false)
  const plain = app.add('plain', {
    text: ['x-1', 'x-2'].join('\n'), memo: 'm-2', face: 'serif',
    textColor: '#123456', size: { w: 221, h: 190 }, x: 25, y: -30, z: 2
  })
  const bytes = Buffer.from(Array.from({ length: 32 }, (_, i) => i))
  const file = app.add('file', { data: `data:application/octet-stream;base64,${bytes.toString('base64')}` })
  Object.assign(app.b.view, { three: true, backs: true, yaw: Math.PI, s: 1.25 })
  const [restored] = app.imported(await backup(app))
  const [sheet, text, binary] = restored.items
  assert.deepEqual(structuredClone(sheet.cells), structuredClone(table.cells))
  for (const key of ['text', 'memo', 'face', 'textColor', 'x', 'y', 'z']) assert.equal(text[key], plain[key])
  assert.deepEqual(structuredClone(text.size), plain.size)
  assert.equal(binary.data, file.data)
  for (const key of ['three', 'backs', 'yaw', 's']) assert.equal(restored.view[key], app.b.view[key])
})

test('older notes migrate to memo fields once; orphaned links are removed', async () => {
  const app = workspace()
  app.add('goal', { text: 't-1', memo: 'm-1', rows: [{ ...app.row('ref'), ref: 'missing' }] })
  app.add('bars', { chartLinks: ['missing'] })
  app.b.edges.push({ a: 'missing', b: app.b.items[0].id })
  const [restored] = app.imported(await backup(app))
  const [goal, bars] = restored.items
  assert.equal(goal.text, '')
  assert.equal(goal.memo, 'm-1\nt-1')
  app.migrateNote(goal)
  assert.equal(goal.memo, 'm-1\nt-1')
  assert.equal(goal.rows[0].ref, '')
  assert.equal(app.metrics(restored, goal).complete, false)
  assert.equal(bars.chartLinks[0], '')
  assert.equal(restored.edges.length, 0)
})

test('import rejects duplicate ids, unsupported formats, oversized tables and goal cycles', async () => {
  const app = workspace()
  const a = app.add('goal')
  const b = app.add('goal', { rows: [{ ...app.row('ref'), ref: a.id }] })
  const payload = await backup(app)
  assert.throws(() => app.imported({ ...payload, version: 0 }))
  const items = payload.boards[0].items
  items.push({ ...items[0] })
  assert.throws(() => app.imported(payload))
  items.pop()
  items.push({ ...app.make('table', 0, 0), cells: [Array(101).fill('')] })
  assert.throws(() => app.imported(payload))
  items.pop()
  items[0].rows.push({ ...app.row('ref'), ref: b.id })
  assert.throws(() => app.imported(payload))
})
