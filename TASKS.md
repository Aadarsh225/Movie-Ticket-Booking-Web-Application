# Tasks

One task = one tested commit. A box is ticked only when the work is implemented and its check has been run.
Design details are in [PROJECT_PLAN.md](PROJECT_PLAN.md).

**Current task:** customer pages, while T11 waits for its live login check
**Known errors:** none. T11 is written and pushed but not ticked: completing a real sign-up, logout and login needs `CLERK_SECRET_KEY` in `server/.env`. T12 to T14 need it too.
**Next step:** add the secret key, run the live login check, then T12

Every task also requires passing lint, build and existing tests. **Key** marks tasks needing credentials.

## Phase 1: Planning
- [x] **T01** Plan, checklist, README, Git setup. *Check: plan approved.*

## Phase 2: Frontend foundation
- [x] **T02** npm workspaces, Vite and React, ESLint, Vitest, `.gitignore`. *Check: dev server, build, lint and a sample test run.*
- [x] **T03** Tailwind, theme tokens, typography, global styles. *Check: theme renders in the production build.*
- [x] **T04** Reusable UI: button, input, modal, skeleton, empty and error states, notifications. *Check: component tests.*
- [x] **T05** Router, responsive navigation, footer, 404 page, error boundary. *Check: navigation works at 375, 768 and 1280 px.*

## Phase 3: Backend foundation
- [x] **T06** Express app, environment validation, security middleware, health route. *Check: health test; startup fails on missing config.*
- [x] **T07** PostgreSQL connection, migrations and guarded test database. *Check: tests refuse a non-test database.*
- [x] **T08** Request validation and central error handling. *Check: consistent 400, 404 and 500 responses.*
- [x] **T09** User, movie, cinema, screen and seat tables. *Check: constraint tests.*
- [x] **T10** Show, seat hold, booking and payment tables. *Check: constraint tests, including show overlap.*

## Phase 4: Authentication
- [ ] **T11** Clerk provider, sign-up, login, logout. **Key: Clerk.** *Check: real sign-up and login.*
- [ ] **T12** Backend token verification, user sync, `/api/me`. *Check: missing or invalid token gives 401.*
- [ ] **T13** Admin check and `make-admin` script. *Check: customer gets 403, admin gets through.*
- [ ] **T14** Axios token handling, user context, protected customer and admin routes. *Check: each role is redirected correctly.*

## Phase 5: Movies
- [x] **T15** Public movie API: list, details, search, filters, paging. *Check: API tests.*
- [ ] **T16** Admin movie API: add, edit, archive or delete, feature. *Check: validation and authorization tests.*
- [ ] **T17** TMDB search and import. **Key: TMDB.** *Check: a real import; importing twice makes no duplicate.*
- [x] **T18** Movie card and home page sections. *Check: loading, empty, error and loaded states.*
- [x] **T19** Movie listing with search and filters. *Check: filters survive a page refresh.*
- [x] **T20** Movie details page. *Check: missing optional data and unknown movie are handled.*

## Phase 6: Cinemas and showtimes
- [ ] **T21** Admin cinema API. *Check: API and authorization tests.*
- [ ] **T22** Admin screen and seat layout API. *Check: invalid and duplicate seats are rejected.*
- [ ] **T23** Admin showtime API with overlap detection. *Check: overlap, past date and price tests.*
- [x] **T24** Public showtime API. *Check: past and inactive shows are hidden; dates follow IST.*
- [ ] **T25** Date, cinema and showtime picker on movie details. *Check: selection opens the right show.*

## Phase 7: Seat selection
- [x] **T26** Atomic seat hold and release service. *Check: 50 simultaneous requests for a seat produce one winner; overlapping groups never partly succeed.*
- [x] **T27** Seat availability API. *Check: expired holds appear free; no customer data is exposed.*
- [x] **T28** Interactive seat map. *Check: mouse, touch and keyboard selection.*
- [x] **T29** Price summary and 5-second refresh. *Check: a seat taken in another browser updates and is deselected.*

## Phase 8: Bookings
- [ ] **T30** Create booking with server-side pricing and reference. *Check: tampered seats or prices are rejected.*
- [ ] **T31** Booking list, details and unpaid cancellation API. *Check: another customer's booking is inaccessible.*
- [ ] **T32** Review page with hold countdown. *Check: conflict, expiry and cancel paths.*
- [ ] **T33** Booking history and details pages. *Check: upcoming and past bookings are separated correctly.*
- [ ] **T34** Profile page and account management. *Check: a profile change persists.*

## Phase 9: Payments
- [ ] **T35** Razorpay order creation. **Key: Razorpay.** *Check: amount comes from the booking; expired booking is refused.*
- [ ] **T36** Repeat-safe settlement and signature verification. *Check: forged, repeated and interrupted settlement tests.*
- [ ] **T37** Automatic refund for late or cancelled bookings. *Check: resold seat triggers exactly one refund.*
- [ ] **T38** Razorpay webhook. *Check: bad signature rejected; duplicate and out-of-order events are safe.*
- [ ] **T39** Checkout, success, failure and retry screens. *Check: test-mode payment succeeds and fails end to end.*

## Phase 10: Email and jobs
- [ ] **T40** Inngest setup and booking expiry job. *Check: abandoned booking expires; paid one is settled.*
- [ ] **T41** Email service and templates. **Key: SMTP.** *Check: a real test email arrives; names are escaped.*
- [ ] **T42** Booking and payment confirmation emails with retries. *Check: email failure never affects the booking.*
- [ ] **T43** Movie reminder emails. *Check: sent once, and not for cancelled bookings.*

## Phase 11: Admin dashboard
- [ ] **T44** Admin layout and navigation. *Check: responsive and admin-only.*
- [ ] **T45** Statistics API and overview page. *Check: totals match known data; refunds are excluded from revenue.*
- [ ] **T46** Movie management pages, including TMDB import. *Check: full add, edit and delete flow.*
- [ ] **T47** Cinema and screen pages with seat layout editor. *Check: saved layout matches the customer seat map.*
- [ ] **T48** Showtime management page. *Check: overlap errors are shown clearly.*
- [ ] **T49** Booking management with cancel and refund. *Check: refund updates booking, payment and seats.*
- [ ] **T50** User management. *Check: the last admin cannot be demoted.*
- [ ] **T51** Revenue report by date, movie and cinema. *Check: totals match the overview.*

## Phase 12: Testing and security
- [ ] **T52** Full customer and admin journeys in a browser. *Check: findings fixed and rerun.*
- [ ] **T53** Security review and dependency audit. *Check: findings fixed or documented.*
- [ ] **T54** Accessibility and responsive review. *Check: main flows work by keyboard and at three widths.*

## Phase 13: Finalization
- [ ] **T55** Demo data seed script. *Check: works on an empty database and refuses production.*
- [ ] **T56** Production configuration and bundle optimization. *Check: production build runs locally.*
- [ ] **T57** Deployment guide and final README. *Check: setup steps followed from a fresh clone.*
- [ ] **T58** Final regression run. *Check: all tests, lint and builds pass.*
