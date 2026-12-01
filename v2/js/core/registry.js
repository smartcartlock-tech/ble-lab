// Registry and event bus
// Owner: shell (step 0, frozen). Classic script (shared global scope), see docs/ARCHITECTURE.md
"use strict";
// Screen registry: a stream adds a screen by calling registerScreen() from its own ui file.
// view() returns an HTML string. after() runs after each render of that screen.
const Screens = [];
function registerScreen(key, icon, label, view, after){ Screens.push({key, icon, label, view, after}); }
// Event bus: modules talk through Bus, not through each other's internals.
// Events: 'log' (data = log entry, see docs/CONTRACT.md)
const Bus = { h:{}, on(t,f){ (this.h[t]=this.h[t]||[]).push(f); }, emit(t,d){ (this.h[t]||[]).forEach(f=>{ try{ f(d); }catch(e){ console.error(e); } }); } };
