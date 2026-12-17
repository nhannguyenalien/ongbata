alter table journal_entries
  add column if not exists mood text
    check (mood in ('happy', 'grateful', 'calm', 'nostalgic', 'thoughtful', 'sad'));

alter table journal_entries
  drop constraint if exists journal_entries_category_check;

alter table journal_entries
  add constraint journal_entries_category_check
    check (
      category in (
        'memory', 'memoir', 'event', 'anniversary', 'holiday', 'milestone',
        'daily', 'gratitude', 'reflection', 'family', 'work', 'travel'
      )
    );
