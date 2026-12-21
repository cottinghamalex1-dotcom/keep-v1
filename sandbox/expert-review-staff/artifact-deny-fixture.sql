do $test$ declare
 a uuid := gen_random_uuid(); k uuid := gen_random_uuid(); p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
 r public.keep_sandbox_expert_reviews; again public.keep_sandbox_expert_reviews; rev timestamptz := now();
s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid();
begin
 if has_table_privilege('authenticated','public.keep_sandbox_expert_reviews','SELECT')
   or has_table_privilege('anon','public.keep_sandbox_expert_review_queue','SELECT')
   or has_function_privilege('authenticated','public.keep_sandbox_review_begin(uuid,uuid)','EXECUTE')
 then raise exception 'privilege isolation failed';end if;
 insert into auth.users(id,email) values(a,'expert-review-fixture-'||substr(a::text,1,8)||'@example.invalid');
 insert into public.keeps(id,owner_id,recipient_name,status,published_at) values(k,a,'Synthetic recipient','ready',rev);
 insert into public.keep_purchases(id,owner_id,keep_id,shopify_order_id,shopify_line_item_id,shopify_variant_id,unit_index,purchaser_email,paid_at,status,stripe_checkout_session_id,stripe_payment_intent_id,sandbox_review_offer)
 values(p,a,k,'review-test-'||p,'base','fixture',0,'review-fixture@example.invalid',rev,'reserved','cs_test_base1','pi_base1',true);
 select * into r from public.keep_sandbox_review_begin(k,a);
 select * into again from public.keep_sandbox_review_begin(k,a);
 if r.id is null or r.id is distinct from again.id then raise exception 'duplicate attempt created';end if;
 begin update public.keep_purchases set status='approved' where id=p;raise exception SQLSTATE 'K0021'; exception when raise_exception then null;end;
 update public.keep_sandbox_expert_reviews set stripe_session='cs_test_review1' where id=r.id;
 if public.keep_sandbox_review_settle(r.id,'cs_live_review1','pi_review1',497)
    or public.keep_sandbox_review_settle(r.id,'cs_test_review1','pi_review1',496)
    or not public.keep_sandbox_review_settle(r.id,'cs_test_review1','pi_review1',497)
    or not public.keep_sandbox_review_settle(r.id,'cs_test_review1','pi_review1',497)
 then raise exception 'settlement invalid'; end if;
 if exists(select from public.keep_sandbox_expert_review_queue where purchase_id=p) then raise exception 'unapproved disclosed';end if;
 if public.keep_sandbox_review_consent(p,a,rev+interval '1 second') or not public.keep_sandbox_review_consent(p,a,rev)
 then raise exception 'revision consent failed'; end if;
 insert into public.keep_fulfillment(purchase_id,order_reference,approved_revision) values(p,'QA review fixture',rev)
 on conflict(purchase_id) do update set approved_revision=excluded.approved_revision;
 if public.keep_sandbox_review_prepare_proof(p,a,rev,repeat('a',64),gen_random_uuid()) is not null
 then raise exception 'Absent render/object produced a proof';end if;
 if public.keep_sandbox_review_approve_proof(p,a,gen_random_uuid(),'[]','{}',true)
    or public.keep_sandbox_review_approve_proof(p,a,gen_random_uuid(),'[]','{}',false)
 then raise exception 'Absent proof or consent advanced approval';end if;
 if (select status from public.keep_purchases where id=p)<>'reserved' then raise exception 'Negative proof changed lifecycle';end if;
 if has_function_privilege('anon','public.keep_sandbox_staff_current_artifact(uuid,uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.keep_sandbox_review_approve_proof(uuid,uuid,uuid,jsonb,jsonb,boolean)','EXECUTE')
    or has_function_privilege('authenticated','public.keep_sandbox_review_prepare_proof(uuid,uuid,timestamptz,text,uuid)','EXECUTE')
    or has_table_privilege('authenticated','public.keep_sandbox_review_artifacts','SELECT')
 then raise exception 'Browser role has artifact proof privileges';end if;
 insert into public.keep_production_artwork(purchase_id,revision,keep_id,artworks) values(p,rev,k,'[{"fixture":true}]'::jsonb);
 update public.keep_fulfillment set engraving_approved=true where purchase_id=p;
 update public.keep_purchases set status='approved' where id=p;
 if not exists(select from public.keep_sandbox_expert_review_queue where purchase_id=p) then raise exception 'missing queue row'; end if;
 if public.keep_sandbox_review_staff_queue(a,'list',null)->>'allowed' is distinct from 'false'
   or has_function_privilege('anon','public.keep_sandbox_review_staff_queue(uuid,text,uuid)','EXECUTE')
   or has_function_privilege('authenticated','public.keep_sandbox_review_staff_queue(uuid,text,uuid)','EXECUTE')
 then raise exception 'Staff privilege test failed';end if;
 insert into auth.users(id,email) values(s1,'staff-one-'||s1||'@example.invalid'),(s2,'staff-two-'||s2||'@example.invalid');
 insert into public.keep_sandbox_review_staff(reviewer_id,enabled) values(s1,true),(s2,true);
 if jsonb_array_length(public.keep_sandbox_review_staff_queue(s1,'list',null)->'items')<>1 then raise exception 'Eligible review missing';end if;
 if public.keep_sandbox_review_staff_queue(s1,'finish',r.id)->>'invalid' is distinct from 'true' then raise exception 'Unsupported release action left open';end if;
 if public.keep_sandbox_review_staff_queue(s2,'claim',gen_random_uuid())->>'conflict' is distinct from 'true' then raise exception 'Unknown review accepted';end if;
 if exists(select from public.keep_sandbox_staff_current_artifact(r.id,s1))
    or exists(select from public.keep_sandbox_staff_current_artifact(r.id,s2))
 then raise exception 'Legacy approval provided staff artifact access without a bound proof';end if;
 if public.keep_sandbox_review_staff_queue(s1,'claim',r.id)->'items'->0->>'assignment' is distinct from 'mine' then raise exception 'Claim did not assign';end if;
 if public.keep_sandbox_review_staff_queue(s1,'claim',r.id)->'items'->0->>'assignment' is distinct from 'mine' then raise exception 'Claim retry not idempotent';end if;
 if public.keep_sandbox_review_staff_queue(s2,'claim',r.id)->>'conflict' is distinct from 'true'
   or jsonb_array_length(public.keep_sandbox_review_staff_queue(s2,'list',null)->'items')<>0
 then raise exception 'Second reviewer saw or stole assigned review';end if;
 if public.keep_sandbox_review_staff_queue(s1,'list',null)->'items'->0 ?| array['keep_id','purchase_id','recipient_token','media','signedUrl']
 then raise exception 'Staff response leaked order/media identifiers';end if;
 update public.keep_fulfillment set approved_revision=rev+interval '1 second' where purchase_id=p;
 if jsonb_array_length(public.keep_sandbox_review_staff_queue(s1,'list',null)->'items')<>0 then raise exception 'Stale revision exposed';end if;
 update public.keep_fulfillment set approved_revision=rev where purchase_id=p;
 update public.keep_sandbox_review_staff set enabled=false where reviewer_id=s1;
 if public.keep_sandbox_review_staff_queue(s1,'list',null)->>'allowed' is distinct from 'false' then raise exception 'Staff offboarding ignored';end if;
 begin update public.keep_purchases set status='in_production' where id=p;raise exception SQLSTATE 'K0022'; exception when raise_exception then null;end;
 update public.keep_sandbox_expert_reviews set state='completed' where id=r.id;
 update public.keep_purchases set status='in_production' where id=p;
 insert into public.keep_purchases(id,shopify_order_id,shopify_line_item_id,shopify_variant_id,unit_index,purchaser_email,paid_at,status,stripe_checkout_session_id,stripe_payment_intent_id,sandbox_review_offer,sandbox_review_cart_paid)
 values(p2,'review-test-'||p2,'base','fixture',0,'cart-fixture@example.invalid',rev,'paid','cs_test_base2','pi_base2',true,true);
 if not exists(select from public.keep_sandbox_expert_reviews where purchase_id=p2 and source='cart' and state='paid') then raise exception 'missing cart entitlement';end if;
end $test$;