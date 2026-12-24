-- Rule checks. Every line prints ok or FAIL. Run on a local Postgres with stub auth/storage schemas, never on the live project.
\set QUIET 1
\pset format unaligned
\pset tuples_only on
create function public.t_err(q text, want text) returns text language plpgsql as $$
begin execute q; return 'FAIL (no error): ' || q;
exception when others then return case when sqlerrm ilike '%'||want||'%' then 'ok   ' else 'FAIL ' end || sqlerrm; end $$;
create function public.t_is(a text, b text, n text) returns text language sql as $$ select case when a is not distinct from b then 'ok   ' else 'FAIL got '||coalesce(a,'null')||' ' end || n $$;
\set a '00000000-0000-0000-0000-00000000000a'
\set b '00000000-0000-0000-0000-00000000000b'
\set c '00000000-0000-0000-0000-00000000000c'
insert into auth.users(id,email) values (:'a','a@x.pk'),(:'b','b@x.pk'),(:'c','c@x.pk');
set role authenticated;
set test.uid = :'a';
select t_err($$insert into listings(title,category,price,city) values('Honda CD 70 2023','bikes',150000,'Lahore')$$,'mobile number');
select t_err($$select set_my_phone('12345')$$,'valid Pakistani');
select set_my_phone('+923001111111');
select t_is(my_phone(),'+923001111111','own phone readable');
select t_err($$select * from private_contacts$$,'permission denied');
update profiles set name='Seller A' where id=auth.uid();
select t_err($$update profiles set cnic_verified=true where id=auth.uid()$$,'permission denied');
select t_err($$insert into listings(title,category,price,city,featured_until) values('Honda CD 70','bikes',150000,'Lahore',now())$$,'permission denied');
select t_err($$insert into listings(title,description,category,price,city) values('Honda CD 70','call 0300 1234567','bikes',150000,'Lahore')$$,'remove the phone');
select t_err($$insert into listings(title,description,category,price,city) values('Honda CD 70','call 0300 123 4567','bikes',150000,'Lahore')$$,'remove the phone');
select t_err($$insert into listings(title,description,category,price,city) values('Honda CD 70','0300-123-4567','bikes',150000,'Lahore')$$,'remove the phone');
select t_err($$insert into listings(title,category,price,city) values('Honda CD 70','bikes',99999999999,'Lahore')$$,'price_max');
select t_is(has_phone_number('Plot 5 marla, price 3 500 000, 0 repairs, 2 300 sq ft')::text,'false','normal numbers are allowed');
insert into listings(title,category,price,city) values('Honda CD 70 2023','bikes',150000,'Lahore') returning id \gset
insert into listings(title,category,price,city) values('Sofa set five seater','furniture',50000,'Lahore');
set test.uid = :'b';
select t_err(format('select make_offer(%L,135000,12)',:'id'),'mobile number');
select set_my_phone('+923002222222');
select t_err(format('select make_offer(%L,50000,12)',:'id'),'at least 40');
select t_is((make_offer(:'id',135000,12)).status::text,'pending','offer made');
select t_err(format('select make_offer(%L,136000,12)',:'id'),'already have an open offer');
select id as conv from open_conversation(:'id') \gset
insert into messages(conversation_id,body) values(:'conv','Is it available?');
select t_err(format($$insert into messages(conversation_id,body) values(%L,'my no 03001234567')$$,:'conv'),'only after a deal');
select t_err(format($$insert into messages(conversation_id,body,sender_id) values(%L,'x',%L)$$,:'conv',:'a'),'permission denied');
select id as offer from offers \gset
set test.uid = :'a';
select t_is((select offers||'/'||chats from my_badges()),'1/1','seller has 1 offer and 1 chat waiting');
select mark_read(:'conv');
select t_is((select chats::text from my_badges()),'0','chat marked read');
update listings set price=151000 where id=:'id'; update listings set price=150000 where id=:'id';
select t_is((select active_ads||'/'||live_offers||'/'||closing_today from marketplace_stats()),'2/1/1','home numbers');
set test.uid = :'b';
set test.uid = :'c';
select t_is(count(*)::text,'0','stranger sees no raw offers') from offers;
select t_is(count(*)::text,'0','stranger sees no messages') from messages;
select t_is(buyer_label,'Buyer 1','board is masked') from public_offer_board(:'id');
update listings set price=1 where id=:'id';
select t_is((select price::text from listings where id=:'id'),'150000','stranger cannot edit ad');
select set_my_phone('+923003333333');
select make_offer(:'id',120000,24);
select t_is((select count(*)::text from live_offer_feed()),'2','live strip shows live offers');
set test.uid = :'a';
select t_is((respond_offer(:'offer','counter',145000)).id::text,null,'countered');
begin; select t_is((respond_offer(:'offer','accept')).price::text,'135000','seller accept uses the buyer''s own amount'); rollback;
set test.uid = :'b';
select id as deal from respond_offer(:'offer','accept_counter') \gset
select t_is((select price::text from deals),'145000','deal at counter price');
select t_is(reveal_phone(:'deal'),'+923001111111','buyer sees seller phone');
select t_err('select delete_my_account()','deal in progress');
set test.uid = :'c';
select t_err(format('select reveal_phone(%L)',:'deal'),'Not your deal');
set test.uid = :'b';
select t_err(format('select leave_review(%L,5)',:'deal'),'only after');
select confirm_deal(:'deal');
set test.uid = :'a';
select confirm_deal(:'deal');
select leave_review(:'deal',4,'good buyer');
select t_is((select status::text from listings where id=:'id'),'sold','ad sold');
select t_is((select status::text from public_offer_board(:'id') where buyer_label='Buyer 2'),'expired','other open offers end when the ad is sold');
select t_is((select count(*)::text from live_offer_feed()),'0','sold ad leaves the live strip');
select t_err($$update listings set status='active' where status='sold'$$,'cannot change');
select t_err($$delete from listings$$,'permission denied');
select t_err($$update listings set price=5 where status='sold'$$,'can no longer be edited');
select t_err($$update listings set hidden=false$$,'permission denied');
select delete_my_account();
reset role;
select t_is((select name||'|'||city from profiles where id=:'a'),'Deleted user|','profile wiped');
select t_is((select count(*)::text from auth.users where id=:'a'),'0','login removed');
select t_is((select count(*)::text from private_contacts where user_id=:'a'),'0','phone removed');
select t_is((select string_agg(title,',') from listings where seller_id=:'a'),'Removed ad','ads removed, deal ad blanked');
select t_is((select count(*)::text from deals),'1','deal history kept');
select t_is((select text from reviews),'','review text removed');
select t_is((select count(*)::text from messages),'0','chats removed');
set role authenticated;
select t_err($$insert into listings(title,category,price,city) values('Ghost ad here','bikes',1000,'Lahore')$$,'mobile number');
set role anon; set test.uid='';
select t_is((select count(*)::text from listings),'1','anon can browse');
select t_err('select * from offers','permission denied');
select t_err('select delete_my_account()','permission denied');
select t_err('select expire_offers()','permission denied');
reset role;
insert into auth.users(id,email) select ('00000000-0000-0000-0000-0000000000'||n)::uuid, n||'@r.pk' from generate_series(20,24) n;
insert into listings(id,seller_id,title,category,price,city) select '00000000-0000-0000-0000-0000000000f1',:'b','Suspicious phone ad','mobiles',5000,'Lahore' ;
insert into reports(listing_id,reporter_id,reason) select '00000000-0000-0000-0000-0000000000f1',('00000000-0000-0000-0000-0000000000'||n)::uuid,'Fake or scam' from generate_series(20,24) n;
set role anon;
select t_is((select count(*)::text from listings where id='00000000-0000-0000-0000-0000000000f1'),'0','ad hidden after 5 reports');
