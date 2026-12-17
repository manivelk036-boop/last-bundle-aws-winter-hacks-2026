#!/usr/bin/env python3
"""Optional developer-only UI check: requires Playwright and a local Chromium."""
import os
from playwright.sync_api import sync_playwright, expect
url=os.getenv('LAST_BUNDLE_UI','http://127.0.0.1:5173')
with sync_playwright() as k:
 opts={'headless':True}
 if os.getenv('CHROMIUM_EXECUTABLE'):opts['executable_path']=os.environ['CHROMIUM_EXECUTABLE']
 b=k.chromium.launch(**opts)
 page=b.new_page(viewport={'width':1280,'height':1100})
 errors=[]
 page.on('pageerror',lambda err: errors.append(str(err)))
 page.goto(url)
 page.get_by_role('button',name='Reset demo').click()
 page.get_by_role('button',name='Claim as A').click()
 expect(page.get_by_text('Waiting for check-in',exact=True)).to_be_visible()
 expect(page.get_by_role('button',name='Reassign to B')).to_be_enabled(timeout=30000)
 page.get_by_role('button',name='Reassign to B').click()
 page.get_by_role('button',name='Check B in to stop the timer').click()
 page.get_by_role('button',name='Try A’s old code').click()
 expect(page.get_by_text('A’s revoked code was rejected.')).to_be_visible()
 page.get_by_role('button',name='Race B’s code twice').click()
 expect(page.get_by_text('Verified: 1 accepted, 1 rejected, 1 completion.')).to_be_visible()
 expect(page.get_by_test_id('completion')).to_have_text('1 / 1')
 page.screenshot(path='evidence/dashboard.png',full_page=True)
 page.set_viewport_size({'width':390,'height':844})
 page.reload()
 expect(page.get_by_test_id('completion')).to_have_text('1 / 1')
 assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
 assert not errors,errors
 b.close()
print('PASS: Chromium desktop launched the full demo, verified stale/current race messages, and mobile layout fits at 390 px.')
