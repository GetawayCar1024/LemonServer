import assert from 'node:assert/strict';
import { withBrowser } from './browser_harness.mjs';

await withBrowser(async ({ api, js, wait, click, drag, open, delay }) => {
  await api('POST', '/api/contests', { name: 'result-test' });
  const base = '/api/contests/result-test';
  for (const name of ['a', 'b']) {
    for (const [ext, content] of [['in', '1\n'], ['out', '1\n']]) await api('PUT', base + '/files/upload?' + new URLSearchParams({ root: 'data', path: `${name}/1.${ext}` }), undefined, content);
    await api('POST', base + '/tasks', { problemTitle: name.toUpperCase(), sourceFileName: name, standardInputCheck: true, standardOutputCheck: true,
      testCases: [{ fullScore: 100, timeLimit: 1000, memoryLimit: 128, inputFiles: [`${name}/1.in`], outputFiles: [`${name}/1.out`] }] });
  }
  const source = value => `#include <cstdio>\nint main(){puts("${value}");}\n`;
  for (const [user, a, b] of [['alice', 1, 0], ['bob', 1, 1], ['carol', 0, 0]]) for (const [name, value] of [['a', a], ['b', b]])
    await api('PUT', base + '/files/upload?' + new URLSearchParams({ root: 'source', path: `${user}/${name}.cpp` }), undefined, source(value));
  await api('POST', base + '/refresh'); await api('POST', base + '/judge', { mode: 'all' });
  for (let i = 0; i < 1200; i++) { if (!(await api('GET', '/api/judge/status')).judging) break; await delay(50); }
  await api('PUT', base + '/files/upload?' + new URLSearchParams({ root: 'source', path: 'dave/a.cpp' }), undefined, source(1));
  await api('POST', base + '/refresh');
  const totals = async () => Object.fromEntries((await api('GET', base)).contestants.map(ct => [ct.name, ct.totalScore]));
  assert.deepEqual(await totals(), { alice: 100, bob: 200, carol: 0, dave: -1 }, 'server results before opening the page');
  await open('result-test', 'results');
  await wait('!!document.querySelector("[data-result-sort=total]")');
  const order = () => js(`[...document.querySelectorAll('tr[data-contestant]')].map(row=>row.dataset.contestant)`);
  assert.deepEqual(await order(), ['bob', 'alice', 'carol', 'dave'], 'page totals: ' + JSON.stringify(await js('S.contest.contestants.map(ct=>[ct.name,ct.totalScore,ct.totalUsedTime])')) + ' server: ' + JSON.stringify(await totals()));
  // Equal scores use measured total CPU time before name order; do not assume both runs took 0 ms.
  const tied = (await api('GET', base)).contestants.filter(ct => ct.name === 'alice' || ct.name === 'carol')
    .sort((a, b) => a.totalUsedTime - b.totalUsedTime || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).map(ct => ct.name);
  await js(`document.querySelector('[data-result-sort="task:1"]').click()`);
  assert.deepEqual(await order(), ['bob', ...tied, 'dave']);
  await js(`document.querySelector('[data-result-sort="task:1"]').click()`);
  assert.deepEqual(await order(), [...tied, 'bob', 'dave']);
  await js(`document.querySelector('[data-result-sort=name]').click()`);
  assert.deepEqual(await order(), ['alice', 'bob', 'carol', 'dave']);
  await click('[data-result-key="alice|0"]');
  assert.equal(await js('S.resultSel.size'), 1);
  await click('[data-result-key="alice|0"]');
  assert.equal(await js('S.resultSel.size'), 0);
  await click('[data-result-key="alice|0"]');
  await click('[data-result-key="bob|1"]', { modifiers: 2 });
  await js(`document.querySelector('[data-result-sort=total]').click()`);
  assert.deepEqual(await js('[...S.resultSel].sort()'), ['alice|0', 'bob|1']);
  await js('reloadContest().then(()=>route())');
  assert.deepEqual(await js('[...S.resultSel].sort()'), ['alice|0', 'bob|1']);
  await js('S.resultSel.clear();route()');
  await drag('[data-result-key="bob|0"]', '[data-result-key="carol|1"]');
  assert.deepEqual(await js('[...S.resultSel].sort()'), ['alice|0', 'alice|1', 'bob|0', 'bob|1', 'carol|0', 'carol|1']);
  await click('tr[data-contestant="alice"] .name');
  assert.deepEqual(await js('[...S.resultSel]'), ['alice|*']);
  await click('tr[data-contestant="alice"] .name');
  assert.equal(await js('S.resultSel.size'), 0);
  console.log('PASS score/name ordering and click-again result deselection');

  // B is deliberately made unjudged. Selecting only A must not judge B as a side effect.
  await api('PUT', base + '/files/upload?' + new URLSearchParams({ root: 'source', path: 'alice/b.cpp' }), undefined, source(1));
  await js('reloadContest().then(()=>route())');
  await wait('!!document.querySelector("[data-judge-scope]")');
  assert.equal(await js(`document.querySelector('[data-judge-scope]').textContent`), '全部题目');
  await click('[data-judge-scope]');
  await wait(`!!document.querySelector('[data-judge-task="1"]')`);
  await click('[data-judge-task="1"]');
  assert.equal(await js(`document.querySelector('[data-judge-scope]').textContent`), 'A');
  await click('.legend'); // outside: closes the picker
  assert.equal(await js('!!document.querySelector(".scope-menu")'), false);
  // "rejudge by state" offers every state, counted within the chosen tasks only
  await js(`[...document.querySelectorAll('.toolbar button')].find(button=>button.textContent.startsWith('按状态重测')).click()`);
  await wait('!!document.querySelector(".menu .mi")');
  const ac = await js(`[...document.querySelectorAll('.menu .mi')].find(item=>item.textContent.startsWith('AC'))?.querySelector('.count').textContent`);
  assert.equal(ac, '2', 'alice and bob have an AC on task A (dave is not judged yet)');
  await js('closeMenu()');
  await js(`[...document.querySelectorAll('.toolbar button')].find(button=>button.textContent==='全部').click()`);
  for (let i = 0; i < 1200; i++) { if (!(await api('GET', '/api/judge/status')).judging) break; await delay(50); }
  const alice = await api('GET', base + '/contestants/alice');
  assert.equal(alice.details[0].judged, true);
  assert.equal(alice.details[1].judged, false);
  assert.equal((await api('GET', base + '/contestants/bob')).details[1].taskScore, 100);
  console.log('PASS judge buttons work on the chosen tasks and leave other results untouched');

  await js(`S.judgeTasks=null;route()`);
  await wait('!!document.querySelector("[data-judge-scope]")');
  await js(`S.contest.contestants.find(ct=>ct.name==='carol').totalScore=500;S.resultSort={key:'total',direction:-1};rerenderResults()`);
  assert.equal((await order())[0], 'carol');
  const scroll = await js(`(()=>{for(let i=0;i<60;i++) S.contest.contestants.push({...S.contest.contestants[0],name:'scroll-'+i});rerenderResults();const wrap=document.querySelector('.results-wrap');wrap.scrollTop=600;return wrap.scrollTop;})()`);
  await js(`S.contest.contestants.find(ct=>ct.name==='bob').totalScore=600;rerenderResults()`);
  assert.equal((await order())[0], 'bob');
  assert.equal(await js(`document.querySelector('.results-wrap').scrollTop`), scroll);
  console.log('PASS live score sorting preserves the vertical scroll offset');

  // The judging above is over, but a status poll still under way can reload the contest as busy, and a busy
  // contest cannot be reordered: wait until the page has stopped polling and knows the contest is idle.
  await js(`location.hash='#/contest/result-test/tasks'`);
  await wait('!!document.querySelector(".tree-list") && !S.judge.timer && !pollBusy');
  await js('reloadContest()');
  await wait('!S.contest.busy');
  await js(`S.resultSel=new Set(['bob|1']);S.resultAnchor='bob|1';S.resultSort={key:'task:1',direction:-1};moveTaskTo(1,0)`);
  assert.deepEqual(await js('[...S.resultSel]'), ['bob|0'],
    await js(`'busy: ' + S.contest.busy + ', messages: ' + [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ')`));
  assert.equal(await js('S.resultSort.key'), 'task:0');
  assert.equal((await api('GET', base + '/contestants/bob')).details[0].taskScore, 100);
  console.log('PASS selection and sort follow the same task after reordering');
});
