do $test$ declare
 a uuid := gen_random_uuid(); k uuid := gen_random_uuid(); p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
 r public.keep_sandbox_expert_reviews; again public.keep_sandbox_expert_reviews; rev timestamptz := now(); p3 uuid:=gen_random_uuid(); k3 uuid:=gen_random_uuid(); k2 uuid:=gen_random_uuid(); u public.keep_sandbox_expert_reviews;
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
 insert into public.keep_production_artwork(purchase_id,revision,keep_id,artworks) values(p,rev,k,'[{"fixture":true}]'::jsonb);
 update public.keep_fulfillment set engraving_approved=true where purchase_id=p;
 update public.keep_purchases set status='approved' where id=p;
 if not exists(select from public.keep_sandbox_expert_review_queue where purchase_id=p) then raise exception 'missing queue row'; end if;
 update public.keep_fulfillment set issue_flag=true where purchase_id=p;
 if exists(select from public.keep_sandbox_expert_review_queue where purchase_id=p) then raise exception 'unallocated refund hold leaked review metadata';end if;
 update public.keep_fulfillment set issue_flag=false where purchase_id=p;
 begin update public.keep_purchases set status='in_production' where id=p;raise exception SQLSTATE 'K0022'; exception when raise_exception then null;end;
 update public.keep_sandbox_expert_reviews set state='completed' where id=r.id;
 update public.keep_purchases set status='in_production' where id=p;
 insert into public.keep_purchases(id,shopify_order_id,shopify_line_item_id,shopify_variant_id,unit_index,purchaser_email,paid_at,status,stripe_checkout_session_id,stripe_payment_intent_id,sandbox_review_offer,sandbox_review_cart_paid)
 values(p2,'review-test-'||p2,'base','fixture',0,'cart-fixture@example.invalid',rev,'paid','cs_test_base2','pi_base2',true,true);
 if not exists(select from public.keep_sandbox_expert_reviews where purchase_id=p2 and source='cart' and state='paid') then raise exception 'missing cart entitlement';end if;
 insert into public.keeps(id,owner_id,recipient_name,status,published_at) values(k2,a,'Synthetic bundled recipient','ready',rev);
 update public.keep_purchases set owner_id=a,keep_id=k2,status='reserved' where id=p2;
 select * into u from public.keep_sandbox_review_request_refund(k2,a);
 if u.state<>'refund_pending' or u.source<>'cart' or u.stripe_intent<>'pi_base2' then raise exception 'bundled refund claim changed its payment target';end if;
 select * into again from public.keep_sandbox_review_request_refund(k2,a);
 if again.id<>u.id then raise exception 'bundled refund claim is not idempotent';end if;
 insert into public.keeps(id,owner_id,recipient_name,status,published_at) values(k3,a,'Synthetic refund fixture','ready',rev);
 insert into public.keep_purchases(id,owner_id,keep_id,shopify_order_id,shopify_line_item_id,shopify_variant_id,unit_index,purchaser_email,paid_at,status,stripe_checkout_session_id,stripe_payment_intent_id,sandbox_review_offer)
 values(p3,a,k3,'review-test-'||p3,'base','fixture',0,'review-fixture@example.invalid',rev,'reserved','cs_test_base3','pi_base3',true);
 select * into u from public.keep_sandbox_review_begin(k3,a);
 update public.keep_sandbox_expert_reviews set stripe_session='cs_test_refund1' where id=u.id;
 if not public.keep_sandbox_review_settle(u.id,'cs_test_refund1','pi_refund1',497) then raise exception 'refund fixture not settled';end if;
 if not public.keep_sandbox_review_consent(p3,a,rev) then raise exception 'refund fixture consent failed';end if;
 select * into u from public.keep_sandbox_review_request_refund(k3,a);
 if u.state<>'refund_pending' or u.revision is not null or u.consenting_owner is not null then raise exception 'refund did not immediately revoke permission';end if;
 if public.keep_sandbox_review_consent(p3,a,rev) then raise exception 'refunding order regained access';end if;
 begin perform public.keep_sandbox_review_begin(k3,a);raise exception SQLSTATE 'K0023'; exception when raise_exception then null;end;
end $test$;