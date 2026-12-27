-- Synthetic accounts and Keeps; rollback before any outward side effect.
do $$
declare creator uuid:=gen_random_uuid(); recipient uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); unverified uuid:=gen_random_uuid();
 k1 uuid:=gen_random_uuid(); k2 uuid:=gen_random_uuid(); k3 uuid:=gen_random_uuid(); draft uuid:=gen_random_uuid(); card uuid; recipient_address text;
begin
 if has_function_privilege('anon','public.keep_vault_claim(uuid,uuid)','EXECUTE')
 or has_function_privilege('authenticated','public.keep_vault_claim(uuid,uuid)','EXECUTE')
 or has_function_privilege('authenticated','public.keep_vault_list(uuid,integer)','EXECUTE')
 or has_function_privilege('authenticated','public.keep_vault_can_open(uuid,uuid)','EXECUTE')
 or has_table_privilege('authenticated','public.keep_recipient_vault','SELECT')
 or has_table_privilege('anon','public.keep_recipient_vault','INSERT') then raise exception 'Vault exposed directly'; end if;
 begin
  recipient_address:='vault-recipient-'||recipient||'@example.invalid';
  insert into auth.users(id,email,email_confirmed_at) values
   (creator,'vault-creator-'||creator||'@example.invalid',now()),
   (recipient,recipient_address,now()),
   (other,'vault-other-'||other||'@example.invalid',now()),
   (unverified,'vault-unverified-'||unverified||'@example.invalid',null);
  insert into public.keeps(id,owner_id,recipient_name,status,published_at,published_project) values
   (k1,creator,'Synthetic recipient','ready',now(),'{}'),
   (k2,creator,'Synthetic recipient','ready',now(),'{}'),
   (k3,creator,'Synthetic recipient','ready',now(),'{}'),
   (draft,creator,'Draft','draft',null,'{}');
  select recipient_token into card from public.keeps where id=k1;
  insert into keep_private.recipient_edit_contacts(keep_id,email,verified_at) values(k2,recipient_address,now());
  if public.keep_vault_claim(k1,creator)<>'unavailable' then raise exception 'Creator can claim'; end if;
  if public.keep_vault_claim(k1,unverified)<>'verify_email' then raise exception 'Unverified account can claim'; end if;
  if public.keep_vault_claim(draft,recipient)<>'unavailable' then raise exception 'Draft can be claimed'; end if;
  if public.keep_vault_claim(k2,other)<>'unavailable' then raise exception 'Wrong verified recipient can claim'; end if;
  if public.keep_vault_claim(k1,recipient)<>'saved' or public.keep_vault_claim(k1,recipient)<>'saved' then raise exception 'Claim not idempotent'; end if;
  if public.keep_vault_claim(k1,other)<>'unavailable' then raise exception 'Second account can take gift'; end if;
  if public.keep_vault_claim(k2,recipient)<>'saved' then raise exception 'Assigned email denied'; end if;
  if public.keep_vault_claim(k3,other)<>'saved' then raise exception 'Independent recipient denied'; end if;
  if jsonb_array_length(public.keep_vault_list(recipient,0))<>2 or jsonb_array_length(public.keep_vault_list(other,0))<>1 or jsonb_array_length(public.keep_vault_list(creator,0))<>0 then raise exception 'Cross-account vault visibility'; end if;
  if public.keep_vault_can_open(k1,other) or not public.keep_vault_can_open(k1,recipient) or public.keep_vault_can_open(draft,recipient) then raise exception 'Playback authorization check failed'; end if;
  if (select recipient_token from public.keeps where id=k1)<>card then raise exception 'Changed NFC credential'; end if;
  update public.keeps set status='draft',published_at=null where id=k1;
  if public.keep_vault_can_open(k1,recipient) then raise exception 'Unpublished film still openable'; end if;
  if exists(select 1 from jsonb_array_elements(public.keep_vault_list(recipient,0)) x where x->>'keep_id'=k1::text and x->>'published_project' is not null) then raise exception 'Unpublished manifest leaked'; end if;
  raise exception 'rollback_vault_fixture' using errcode='ZX002';
 exception when sqlstate 'ZX002' then raise notice 'All fixture checks passed; rolled back';
 end;
end $$;
select 'recipient vault claim, isolation, replay, revocation and NFC preservation verified (rollback only)' as result;
