% A housing benefit rule. Read-only.
% A household qualifies if its income is under the limit for its size,
% or if it includes a person with a disability and its income is under the higher limit.
household(ana, 1, 1800).
household(ben, 3, 3200).
household(cleo, 2, 2900).
household(dev, 4, 5200).
has_disability(cleo).
income_limit(1, 2000).
income_limit(2, 2600).
income_limit(3, 3400).
income_limit(4, 4200).
disability_limit(2, 3200).
eligible(H, standard_limit) :-
    household(H, Size, Income),
    income_limit(Size, Limit),
    Income =< Limit.
eligible(H, disability_limit) :-
    household(H, Size, Income),
    has_disability(H),
    disability_limit(Size, Limit),
    Income =< Limit.
