#!/usr/bin/env node
// Local source guards: optional fonts must not gate the application's module
// graph. The separate browser probe holds font CSS to verify startup behavior.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const components=['product-reviews','customer-dashboard','promotions','referrals'];
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const shells=['web/index.html','web/functions/_shared/ssr.js'];

test('shared component styles do not reintroduce blocking remote font imports',()=>{
  for(const name of components)assert.doesNotMatch(read(`web/${name}.css`),/@import\s+(?:url\()?\s*['"]?https?:/i,name);
});

test('both page shells retain the optional non-blocking shared font stylesheet',()=>{
  for(const shell of shells){
    const html=read(shell);
    const link=html.match(/<link\b[^>]*rel="stylesheet"[^>]*href="https:\/\/fonts\.googleapis\.com[^>]+>/)?.[0];
    assert.ok(link,`${shell}: shared font loader exists`);
    assert.match(link,/media="print"/);assert.match(link,/onload="this\.media='all'"/);
    for(const family of ['Inter','Plus+Jakarta+Sans','Manrope'])assert.ok(link.includes('family='+family+':'),`${shell}: ${family} retained`);
  }
});

test('both page shells still include every affected component stylesheet',()=>{
  for(const shell of shells)for(const name of components)assert.equal(read(shell).split(`href="/${name}.css"`).length-1,1,`${shell}: ${name}`);
});
