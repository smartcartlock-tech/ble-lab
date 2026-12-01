# Contract (frozen in step 0)

## Log entry (S.logs[], Bus event 'log')
{ t:number(ms epoch), s:number(session id), dev:string(name or id), kind:'RX'|'TX'|'READ'|'EVT'|'ERR',
  chr:string(characteristic UUID or ''), hex:string('aa bb cc' or ''), ascii:string, len:number, note:string }

Created only by addLog(kind, chr, u8, note) in js/core/store.js. Never mutate old entries.

## Shared state S (js/core/store.js)
tab, dev (BluetoothDevice), server, services[], chars[] ({uuid, svc, ch, props, descs}), seen{id->advert info incl. rssi, rs[], mfg{}, fp},
known{id->{id,name,mine,label,fp,note,...}}, lib[] (command library), seqs[], snaps[], logs[], customUuids[], notifying{}.
Persistence: persist() writes to localStorage keys "blelab.*". Stream D may move this to IndexedDB but must keep the S shape.

## Core functions other streams may call (js/core/ble.js)
pickDevice, connect, disconnect, readChar(uuid), toggleNotify(uuid), listenAll, readAll, writeChar(uuid, Uint8Array, 'resp'|'wnr'), connected().

## Adding a screen
registerScreen(key, icon, label, viewFn, afterFn?) from the stream's own js/ui/*.js. viewFn returns an HTML string.
No stream edits js/app.js, js/core/registry.js or another stream's files.

## Safety rule
Any code path that writes to a characteristic must go through sendGuard() (armed flag + confirm). No auto-send on load.
