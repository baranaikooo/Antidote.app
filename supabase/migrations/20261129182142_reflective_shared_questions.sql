-- Draw once per new match. Prefer questions about a shared top priority when present.
-- Use short, open prompts about specific experiences, with more personal topics left for later.
-- Inspiration: https://storycorps.org/participate/great-questions/
-- https://doi.org/10.1177/0146167297234003
create or replace function profile_private.initialize_shared_question()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into profile_private.shared_conversation_questions (match_id, question)
  select new.id, prompt.question
  from (values
    (null, 'Kedy ti naposledy napadlo, že ti tá chvíľa raz bude chýbať?'),
    (null, 'Akú vetu od niekoho si nesieš so sebou dodnes?'),
    (null, 'Aký zvuk ti vždy pripomenie konkrétne miesto?'),
    ('rodina', 'Ktorú drobnosť si si od niekoho osvojil/a a dodnes ju robíš?'),
    ('rodina', 'Aká drobnosť ti napovie, že sa pri niekom môžeš uvoľniť?'),
    ('rodina', 'Ktorý malý rituál s blízkymi by si si chcel/a zachovať?'),
    ('kariera', 'Kedy si naposledy na niečo zmenil/a názor vďaka človeku, ktorý ťa ani neskúšal presvedčiť?'),
    ('kariera', 'Pri čom si naposledy zabudol/a na čas, lebo ťa bavilo prísť tomu na koreň?'),
    ('kariera', 'Čo by si sa chcel/a naučiť, aj keby sa to nikdy neobjavilo v životopise?'),
    ('stabilita', 'Čo ti kedysi pripadalo ako strata času a dnes si na to čas zámerne robíš?'),
    ('stabilita', 'Čo by si si zo svojho dnešného života chcel/a zachovať, aj keby sa všetko ostatné zmenilo?'),
    ('stabilita', 'Ktorá maličkosť ti aj v chaotický deň pripomenie, že si doma?'),
    ('kreativita', 'Čo by si robil/a častejšie, keby z toho nemuselo nič vzniknúť?'),
    ('kreativita', 'Ktorú obyčajnú vec by si prerobil/a len preto, aby ťa viac tešila?'),
    ('kreativita', 'Čo si naposledy spravil/a po svojom a výsledok ťa prekvapil?'),
    ('sloboda', 'Čo by si skúsil/a, keby si nemusel/a nikomu vysvetľovať prečo?'),
    ('sloboda', 'V čom si si v poslednom čase dovolil/a ísť vlastným tempom?'),
    ('sloboda', 'Ktoré rozhodnutie v tvojom živote najviac vystihuje, čo je pre teba dôležité?')
  ) as prompt(priority, question)
  left join public.profiles p on p.id = new.user_p
  left join public.profiles q on q.id = new.user_q
  order by coalesce(prompt.priority = p.top_priority and p.top_priority = q.top_priority, false) desc,
    pg_catalog.random()
  limit 1;
  return new;
end;
$$;
