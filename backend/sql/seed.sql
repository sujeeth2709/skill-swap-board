-- Demo data. Every demo account uses the password: Password123
-- Safe to run more than once.

INSERT INTO users (name, email, password_hash, bio) VALUES
  ('Aarav Menon',  'aarav@example.com',  '$2b$12$j1slEuSwQIsjQs30jZFwUuZV2t7/LVsi9W9U.qavDvwn5YT6VtMI2', 'Third-year CS. Happy to talk backend all day.'),
  ('Meera Nair',   'meera@example.com',  '$2b$12$j1slEuSwQIsjQs30jZFwUuZV2t7/LVsi9W9U.qavDvwn5YT6VtMI2', 'Design student who sketches on every napkin.'),
  ('Rohan Das',    'rohan@example.com',  '$2b$12$j1slEuSwQIsjQs30jZFwUuZV2t7/LVsi9W9U.qavDvwn5YT6VtMI2', 'Plays guitar, learning to code.'),
  ('Sneha Pillai', 'sneha@example.com',  '$2b$12$j1slEuSwQIsjQs30jZFwUuZV2t7/LVsi9W9U.qavDvwn5YT6VtMI2', 'Preparing for GATE, loves languages.')
ON CONFLICT (email) DO NOTHING;

INSERT INTO skill_posts (user_id, title, description, offering, seeking, category, mode, availability)
SELECT u.id, v.title, v.description, v.offering, v.seeking, v.category, v.mode, v.availability
  FROM (VALUES
    ('aarav@example.com', 'SQL and Java for a bit of Figma',
     'I can walk you through joins, indexes and writing clean Java. I want to learn how to turn a rough idea into a Figma layout.',
     'SQL & Java', 'Figma basics', 'Programming', 'either', 'Weekday evenings'),
    ('meera@example.com', 'UI sketching for Python basics',
     'I can teach wireframing and basic design principles. I want to automate boring spreadsheet work with Python.',
     'UI wireframing', 'Python basics', 'Design', 'online', 'Weekends'),
    ('rohan@example.com', 'Guitar chords for DSA help',
     'I can get you playing your first five songs. I want someone to explain recursion and trees without panic.',
     'Guitar', 'Data structures', 'Music', 'in-person', 'Saturday afternoons, campus'),
    ('sneha@example.com', 'Conversational Hindi for Spanish',
     'I can help with Hindi and Malayalam conversation. I want to practise Spanish with someone patient.',
     'Hindi & Malayalam', 'Spanish', 'Languages', 'online', 'After 8 pm'),
    ('aarav@example.com', 'Resume review for GATE strategy',
     'I can review your resume and mock-interview you. I want advice on how to plan GATE preparation.',
     'Resume reviews', 'GATE strategy', 'Career', 'either', 'Flexible')
  ) AS v(email, title, description, offering, seeking, category, mode, availability)
  JOIN users u ON u.email = v.email
 WHERE NOT EXISTS (SELECT 1 FROM skill_posts p WHERE p.user_id = u.id AND p.title = v.title);

INSERT INTO swap_requests (post_id, requester_id, message, status)
SELECT p.id, rq.id, v.message, v.status
  FROM (VALUES
    ('Guitar chords for DSA help', 'aarav@example.com', 'I can cover recursion and trees in two sessions. Could we start with a chord lesson?', 'pending'),
    ('UI sketching for Python basics', 'rohan@example.com', 'I know enough Python to get you started with pandas. Interested?', 'accepted')
  ) AS v(post_title, email, message, status)
  JOIN skill_posts p ON p.title = v.post_title
  JOIN users rq ON rq.email = v.email
ON CONFLICT (post_id, requester_id) DO NOTHING;
