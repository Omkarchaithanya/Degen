import json
import os
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

assert os.environ.get('MANUS_WEBDEV_TEST_ACTIVE') == '1', 'UI tests must run in the isolated environment.'
base = os.environ['MANUS_WEBDEV_TEST_BASE_URL']
output = Path('/home/ubuntu/degen-drive-verification')
output.mkdir(exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 1440, 'height': 1050}, device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.goto(base, wait_until='networkidle')
    page.get_by_role('heading', name='No lead left hanging.').wait_for()
    assert page.get_by_role('link', name='Callback workspace', exact=True).get_attribute('aria-current') == 'page'
    for tid in [
        'agents-odyssey-ascii',
        'ascii-voice-orb',
        'glyph-mound-voice-input',
        'particle-agent',
        'agent-plan',
        'ai-agent-pipeline',
    ]:
        page.get_by_test_id(tid).first.wait_for(state='visible')
    page.get_by_role('tab', name='Trace', exact=True).click()
    page.get_by_role('tab', name='Plan', exact=True).click()
    page.get_by_role('button', name='Policy', exact=True).click()
    page.get_by_role('button', name='Live', exact=True).click()
    page.screenshot(path=str(output / 'workspace-desktop.png'), full_page=True)
    page.get_by_role('button', name='Run guided demo', exact=True).click()
    page.get_by_text('Complete · Voice-ready, remembered and recovered. Explore the saved trace.', exact=True).wait_for(timeout=45000)
    page.get_by_text('Demo booked · Thu 4:00 PM', exact=True).wait_for()
    page.get_by_text('4/4 phases complete', exact=True).wait_for()
    page.get_by_text('4/4 post-checks').first.wait_for()
    page.get_by_role('button', name='Dots', exact=True).click()
    page.get_by_role('button', name='Glyph', exact=True).click()
    page.screenshot(path=str(output / 'workspace-booked.png'), full_page=True)

    def state():
        return page.evaluate('''async () => {
            const token = localStorage.getItem('degen-drive-workspace-v3');
            return (await fetch('/api/degen/state', {headers:{'X-Degen-Session':token}})).json();
        }''')

    first = state()
    assert len(first['bookings']) == 1
    assert first['runtime']['persistence'] == 'database'
    priya = next(c for c in first['callers'] if c['id'] == 'priya')
    assert len(priya['messages']) >= 4
    priya_receipts = [m['receipt'] for m in priya['messages'] if m.get('receipt')]
    assert any(r.get('rag', {}).get('postCheck', {}).get('passed') is True for r in priya_receipts), 'Expected verified 4-step RAG telemetry on receipt.'
    page.get_by_role('button', name='Interrupt', exact=True).click()
    page.get_by_text('Interrupted · saved', exact=True).wait_for()
    page.get_by_role('button', name='Resume with saved memory', exact=True).click()
    page.get_by_text('Connected · browser demo', exact=True).wait_for()
    page.get_by_role('button', name='Run guided demo', exact=True).click()
    page.wait_for_function('document.querySelector(".guide-banner")?.textContent?.startsWith("Complete")', timeout=45000)
    assert len(state()['bookings']) == 1, 'Repeated guided flow must not duplicate bookings.'
    print('PASS guided callback, interruption recovery, idempotent database booking')

    page.get_by_role('link', name='Caller memory', exact=True).click()
    page.get_by_role('heading', name='They shouldn’t have to repeat themselves.').wait_for()
    page.get_by_role('button', name='Edit remembered preferences', exact=True).first.click()
    page.get_by_label('Budget', exact=True).fill('62000')
    page.get_by_role('button', name='Save preferences', exact=True).click()
    page.get_by_role('dialog').wait_for(state='hidden')
    page.reload(wait_until='networkidle')
    page.get_by_text('62000', exact=True).wait_for()
    assert next(c for c in state()['callers'] if c['id'] == 'priya')['preferences']['budget'] == '62000'
    print('PASS preferences persist across page reload')

    page.get_by_role('link', name='Knowledge base', exact=True).click()
    page.get_by_role('heading', name='One source of truth.').wait_for()
    page.get_by_test_id('rag-inspector').wait_for(state='visible')
    page.get_by_role('button', name='Inspect RAG', exact=True).click()
    page.get_by_text('STEP 1 · STRUCTURED JOIN & BUDGET FIT', exact=True).wait_for(timeout=15000)
    page.get_by_text('STEP 3–4 · ACTION LAYER ROUTER & POLICY GUARD', exact=True).wait_for()
    page.screenshot(path=str(output / 'knowledge-rag-desktop.png'), full_page=True)
    page.get_by_role('button', name='JEE admissions', exact=True).click()
    assert page.locator('.knowledge-item').count() > 0
    page.get_by_label('Search knowledge base').fill('not-a-real-record')
    page.get_by_role('heading', name='No matching records').wait_for()
    page.get_by_role('link', name='Activity & bookings', exact=True).click()
    page.get_by_text('Booked internally', exact=True).wait_for()
    page.get_by_role('link', name='Judge evidence', exact=True).click()
    page.get_by_text('NO LIVE MOSS PROOF YET', exact=True).wait_for()
    page.get_by_text('Recovery recorded', exact=True).wait_for()
    page.get_by_role('link', name='Integrations', exact=True).click()
    page.get_by_role('heading', name='Know what’s connected.').wait_for()
    page.get_by_text('Database backed', exact=True).wait_for()
    print('PASS working caller, knowledge, activity, evidence and integration routes')

    page.get_by_role('link', name='Callback workspace', exact=True).click()
    page.get_by_role('button', name=re.compile('Rahul Verma')).click()
    page.get_by_label('Message as caller').fill('What is the JEE fee?')
    page.get_by_role('button', name='Send message', exact=True).click()
    page.wait_for_function('document.querySelector(".thread")?.textContent?.includes("78,000")', timeout=15000)
    current = state()
    rahul = next(c for c in current['callers'] if c['id'] == 'rahul')
    last = [m for m in rahul['messages'] if m.get('receipt')][-1]
    assert last['receipt']['ttftMs'] is None
    assert '85,000' not in last['text']
    print('PASS caller/course isolation and no fabricated local TTFT')
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(350)
    assert page.evaluate('document.querySelector(".sidebar").getBoundingClientRect().right <= 1'), 'Closed mobile sidebar still overlays the workspace.'
    page.screenshot(path=str(output / 'workspace-mobile.png'), full_page=True)
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Mobile page overflows horizontally.'
    assert page.get_by_role('link', name='Caller memory', exact=True).count() == 0, 'Closed mobile navigation remains accessible.'
    page.get_by_role('button', name='Open navigation', exact=True).click()
    page.keyboard.press('Escape')
    assert page.get_by_role('button', name='Open navigation', exact=True).get_attribute('aria-expanded') == 'false'
    page.get_by_role('button', name='Open navigation', exact=True).click()
    page.get_by_role('link', name='Caller memory', exact=True).click()
    page.get_by_role('heading', name='They shouldn’t have to repeat themselves.').wait_for()
    assert not errors, errors
    print('PASS mobile layout and navigation; no unhandled browser errors')
    browser.close()
(output / 'result.json').write_text(json.dumps({'status': 'passed', 'browserErrors': errors, 'checks': 5}, indent=2) + '\n')
print('Screenshots:', output)
