#!/usr/bin/env python3
"""Pushes for private contacts (axella-actions.private_payloads): who and where only, never the text – and none for a
message already read on the phone before Axella saw it (Signal's read sync, WhatsApp/iMessage/Mail read state).
Invented contacts only. Run: python3 setup/tests/test_private_push.py"""
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
spec = importlib.util.spec_from_file_location('axa', os.path.join(HERE, 'axella-actions.py'))
A = importlib.util.module_from_spec(spec)
spec.loader.exec_module(A)

fails = 0


def ok(c, label):
    global fails
    print(('  ok   ' if c else '  FAIL ') + label)
    fails += 0 if c else 1


def row(**kw):
    r = {'contact': 'c-robin', 'name': 'Robin', 'last_at': '2027-03-15T10:00:00+01:00', 'last_from_me': False, 'unread': 1, 'waiting': 1}
    r.update(kw)
    return r


out, seen = A.private_payloads({'signal': {'chats': [row()]}}, {}, False)
ok(len(out) == 1 and out[0]['title'] == '🔒 Robin' and '1 new on Signal' in out[0]['body'], 'an unread private Signal message: one push, who and where')
ok(seen == {'signal:c-robin': '2027-03-15T10:00:00+01:00'}, '… remembered')
out, _ = A.private_payloads({'signal': {'chats': [row()]}}, seen, False)
ok(out == [], '… and never pushed twice')
out, seen = A.private_payloads({'signal': {'chats': [row(unread=0, waiting=1)]}}, {}, False)
ok(out == [] and seen, 'read on the phone before Axella saw it (still waiting for your answer): no push')
for ch in ('whatsapp', 'imessage', 'mail'):
    out, _ = A.private_payloads({ch: {'chats': [row(unread=0, waiting=2)]}}, {}, False)
    ok(out == [], '%s: already read – no push' % ch)
out, _ = A.private_payloads({'calls': {'chats': [{'contact': 'c-kim', 'name': 'Kim', 'last_at': '2027-03-15T11:00:00+01:00', 'last_from_me': False, 'waiting': 1}]}}, {}, False)
ok(len(out) == 1, 'a channel that knows nothing about reading: "waiting" still counts')
out, _ = A.private_payloads({'signal': {'chats': [row(last_from_me=True)]}}, {}, False)
ok(out == [], 'you wrote last: no push')
out, _ = A.private_payloads({'signal': {'chats': [row(unread=2)]}}, {}, True)
ok(out[0]['title'] == 'Private message' and 'Robin' not in out[0]['body'] and '2 new private messages on Signal' in out[0]['body'], 'discreet: no name')

print()
print('%d failed' % fails if fails else 'all ok')
sys.exit(1 if fails else 0)
