import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compose, type Event, type Kind } from '../supabase/functions/keep-email/messages.ts';
const event=(kind:Kind):Event=>({id:'00000000-0000-4000-8000-000000000000',kind,recipient:'customer@example.com',customer_email:'customer@example.com',reference:'abcdefgh-0000',detail:'<script>alert(1)</script>',subject:'Product question'});
const from='Keep <hello@example.com>', support='support@example.com';
test('support staff can reply to the customer from email',()=>{const m=compose(event('support_alert'),from,support)!;assert.deepEqual(m.to,[support]);assert.equal(m.reply_to,'customer@example.com');assert.ok(m.html.includes('&lt;script&gt;'));assert.ok(!m.html.includes('<script>'));});
test('customer can reply to support; acknowledgment never reflects unverified visitor content',()=>{const m=compose(event('support_received'),from,support)!;assert.deepEqual(m.to,['customer@example.com']);assert.equal(m.reply_to,support);assert.ok(!m.text.includes('alert(1)'));assert.ok(!m.text.includes('Product question'));});
test('admin messages are emailed with the same thread subject',()=>{const reply=compose(event('support_staff_reply'),from,support)!;assert.equal(reply.subject,compose(event('support_received'),from,support)!.subject);assert.match(reply.text,/alert\(1\)/);assert.equal(reply.reply_to,support);});
test('each milestone is branded and includes account-only navigation, not private recipient URLs',()=>{for(const kind of ['purchase','creation_started','words_ready','voice_saved','film_ready','shipped'] as const){const m=compose(event(kind),from,support)!;assert.match(m.text,/https:\/\/app.mykeepcard.com\/my-keeps/);assert.match(m.html,/Some things are worth keeping/);assert.ok(!m.html.includes('recipient_token'));}});
test('invalid recipient or support inbox fails closed',()=>{assert.equal(compose({...event('purchase'),recipient:'bad\nBcc: test@example.com'},from,support),null);assert.equal(compose(event('support_received'),from,'bad'),null);});
test('internal staff alerts can use a separate branded sender without changing customer reply routing',()=>{
 const staffFrom='Keep Notifications <notifications@example.com>';
 const staff=compose(event('support_alert'),from,support,staffFrom)!;
 const customer=compose(event('support_staff_reply'),from,support,staffFrom)!;
 assert.equal(staff.from,staffFrom); assert.equal(staff.reply_to,'customer@example.com');
 assert.equal(customer.from,from); assert.equal(customer.reply_to,support);
});
