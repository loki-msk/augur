% The will. Read-only.
% Mary died. Estate to her surviving children.
% A dead child's share goes to their children.

parent(mary, john).
parent(mary, susan).
parent(mary, robert).
parent(susan, emma).
parent(susan, liam).
parent(liam, noah).

alive(john).
alive(robert).
alive(emma).
alive(noah).

deceased(mary).
deceased(susan).
deceased(liam).

child_of(C, P) :- parent(P, C).

heir(X, surviving_child) :-
    child_of(X, mary),
    alive(X).

heir(X, share_of_predeceased_child) :-
    child_of(C, mary),
    deceased(C),
    child_of(X, C),
    alive(X).
