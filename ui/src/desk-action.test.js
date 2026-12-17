import test from 'node:test';
import assert from 'node:assert/strict';
import {nextDeskAction} from './desk-action.js';
const action=(status,volunteer,codes,staleChecked)=>nextDeskAction({status,volunteer,codes,staleChecked}).id;
test('guides claim, wait, reassignment and B check-in',()=>{
 assert.equal(action('OPEN'), 'claim');assert.equal(action('CLAIMED','A'),null);
 assert.equal(action('NO_SHOW','A'),'reassign');assert.equal(action('CLAIMED','B'),'check-in');
});
test('tests old and current codes in order without acting on missing codes',()=>{
 assert.equal(action('CHECKED_IN','B',{A:'old',B:'new'},false),'stale');
 assert.equal(action('CHECKED_IN','B',{A:'old',B:'new'},true),'race');
 assert.equal(action('CHECKED_IN','B',{},true),null);
});
test('offers receipt after completion or a fresh demo after B misses',()=>{
 assert.equal(action('COMPLETED','B'),'receipt');assert.equal(action('NO_SHOW','B'),'reset');
});
