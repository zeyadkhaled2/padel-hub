begin;
set local lock_timeout = '3s';

-- The submit RPC already checks the caller, locks the author and enforces the weekly cap.
-- Only new submissions are screened. Admin decisions and rewards stay independent.
create function private.screen_community_idea() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  content text := lower(btrim(new.body));
begin
  if new.author_user_id is distinct from auth.uid()
    or new.status <> 'under_review' or new.removed_at is not null
    or char_length(content) not between 15 and 300
    or not exists (select 1 from public.seller_profiles
                   where user_id = new.author_user_id and account_status = 'active')
  then return new; end if;

  -- Short product requests only. Unrecognized request formats, contact
  -- details, numbers, handles, URLs and hidden characters stay in the queue.
  content := translate(content, 'أإآ', 'ااا');
  if content ~ '[^a-zء-غف-ي ،؟?!,.-]' or content ~ '[.][^ ]'
    or content ~ '(.)\1\1\1' then return new; end if;
  content := btrim(regexp_replace(content, '[ ،؟?!,.-]+', ' ', 'g'));
  if content !~ '^(please |can you |could you |ممكن |ياريت |يا ريت )?(add|show|allow|enable|improve|support|let|make|اضف|اظهر|اعرض|السماح|اضافة|يكون|تضيفوا|ضيفوا|ضيف|اضيفوا|نعمل|تحسين|اعملوا|نضيف|عايز|عايزين|تعملوا|يبقى|نقدر) '
    or content !~ '(^| )(filters?|search|shoes?|balls?|accessories|swaps?|sizes?|rackets?|ads?|listings?|sellers?|prices?|photos?|profile|notifications?|compare|comparison|favorites|saved|sort|sorting|dark|map|courts?|location|reviews?|brands?|weights?|فلتر|فلاتر|الفلتر|الفلاتر|الاحذية|الكرات|المقاس|المقاسات|التبديل|التنبيهات|الاشعارات|الاعلان|بحث|البحث|المضارب|مضارب|المضرب|اعلان|اعلانات|الاعلانات|السعر|الاسعار|الصور|مقارنة|المقارنة|اشعارات|المفضلة|الوزن|ترتيب|الملاعب|البروفايل)( |$)'
  then return new; end if;

  if exists (
    select from private.community_ideas i
    where i.author_user_id = new.author_user_id
      and i.created_at >= new.created_at - interval '30 days'
      and (i.status = 'declined' or btrim(regexp_replace(translate(lower(i.body),'أإآ','ااا'), '[ ،؟?!,.-]+',' ','g')) = content)
  ) then return new; end if;

  if content ~ '(^| )(free|buy|sell|discount|code|cash|pay|profit|whatsapp|telegram|contact|call|phone|email|message me|dm|inbox|earn|win|prizes?|giveaway|click|follow me|join me|promo|promotions?|bitcoin|crypto|otp|password|scam|idiot|stupid|fuck|shit|spam|واربح|اربح|ارباح|جائزة|جوائز|تواصلوا|راسلني|تابعوني|اضغط|رابط|واتس|واتساب|تليجرام|رقم|رقمي|تواصل|كلمني|خاص|كود|خصم|تحويل|فلوس|مجان[اي]|نصاب|حرامي|غبي|خرا|كس|كسم|شرموطة|منيوك|حمار|كلب)( |$)'
  then return new; end if;
  new.status := 'public';
  new.published_at := new.created_at;
  return new;
exception when others then
  new.status := 'under_review';
  new.published_at := null;
  return new;
end $$;
revoke all on function private.screen_community_idea() from public, anon, authenticated, service_role;
create trigger screen_community_idea before insert on private.community_ideas
  for each row execute function private.screen_community_idea();
commit;
