import test from 'node:test';
import assert from 'node:assert/strict';
import { renderStudioPayPage } from './studio-team-pay-review.ts';

test('Team Pay views preserve their own identity and use Studio navigation and action typography', async () => {
  for (const title of ['Team Pay Review', 'Rate Cards', 'Photographer View']) {
    const doc = await renderStudioPayPage(title, '<nav class="actions"><a href="#">Rate Cards</a></nav>').text();
    assert.doesNotMatch(doc, /class="studio-brand-meta">/);
    assert.match(doc, /<footer class="studio-build"><a[^>]+aria-label="Studio version [^"]+ and release notes"/);
    assert.doesNotMatch(doc, /<strong>STUDIO ADMIN<\/strong>/);
    assert.match(doc, /href="\/admin\/team-pay" aria-current="page"><svg aria-hidden="true"/);
    assert.match(doc, /\.studio-rail nav a\{[^}]*font-family:var\(--workspace-body\);font-size:\.92rem;font-weight:400/);
    assert.match(doc, /\.actions a,button\.primary,\.studio-actions \.studio-escape\{[^}]*height:2\.5rem[^}]*border-radius:\.375rem[^}]*font-family:var\(--workspace-control\);font-size:\.58rem;font-weight:600;line-height:1;letter-spacing:\.11em;text-transform:uppercase/);
    assert.match(doc, /<link rel="icon" type="image\/svg\+xml" sizes="any" href="\/brand\/helios-team-portal\.svg\?v=1">/);
  }
});
