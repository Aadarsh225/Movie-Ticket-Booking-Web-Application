# Tasks

One task = one tested commit. A box is ticked only when the work is implemented and its check has been run.
Design details are in [PROJECT_PLAN.md](PROJECT_PLAN.md).

**Current task:** T356 to T360, more features
**Known errors:** none
**Next step:** Razorpay can replace the demo gateway once its keys are available. Payments use a demo gateway because Razorpay keys are not available.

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
- [x] **T11** Clerk provider, sign-up, login, logout. **Key: Clerk.** *Check: real sign-up and login.*
- [x] **T12** Backend token verification, user sync, `/api/me`. *Check: missing or invalid token gives 401.*
- [x] **T13** Admin check and `make-admin` script. *Check: customer gets 403, admin gets through.*
- [x] **T14** Axios token handling, user context, protected customer and admin routes. *Check: each role is redirected correctly.*

## Phase 5: Movies
- [x] **T15** Public movie API: list, details, search, filters, paging. *Check: API tests.*
- [x] **T16** Admin movie API: add, edit, archive or delete, feature. *Check: validation and authorization tests.*
- [x] **T17** TMDB search and import, with its admin page. **Key: TMDB.** *Check: a real import from the page; importing twice makes no duplicate.*
- [x] **T18** Movie card and home page sections. *Check: loading, empty, error and loaded states.*
- [x] **T19** Movie listing with search and filters. *Check: filters survive a page refresh.*
- [x] **T20** Movie details page. *Check: missing optional data and unknown movie are handled.*

## Phase 6: Cinemas and showtimes
- [x] **T21** Admin cinema API. *Check: API and authorization tests.*
- [x] **T22** Admin screen and seat layout API. *Check: invalid and duplicate seats are rejected.*
- [x] **T23** Admin showtime API with overlap detection. *Check: overlap, past date and price tests.*
- [x] **T24** Public showtime API. *Check: past and inactive shows are hidden; dates follow IST.*
- [x] **T25** Date, cinema and showtime picker on movie details. *Check: selection opens the right show.*

## Phase 7: Seat selection
- [x] **T26** Atomic seat hold and release service. *Check: 50 simultaneous requests for a seat produce one winner; overlapping groups never partly succeed.*
- [x] **T27** Seat availability API. *Check: expired holds appear free; no customer data is exposed.*
- [x] **T28** Interactive seat map. *Check: mouse, touch and keyboard selection.*
- [x] **T29** Price summary and 5-second refresh. *Check: a seat taken in another browser updates and is deselected.*

## Phase 8: Bookings
- [x] **T30** Create booking with server-side pricing and reference. *Check: tampered seats or prices are rejected.*
- [x] **T31** Booking list, details and unpaid cancellation API. *Check: another customer's booking is inaccessible.*
- [x] **T32** Review page with hold countdown. *Check: conflict, expiry and cancel paths.*
- [x] **T33** Booking history and details pages. *Check: upcoming and past bookings are separated correctly.*
- [x] **T34** Profile page and account management. *Check: a profile change persists.*

## Phase 9: Payments
- [x] **T35** Demo payment gateway and order creation. *Check: amount comes from the booking; expired booking is refused.*
- [x] **T36** Repeat-safe settlement and signature verification. *Check: forged, repeated and interrupted settlement tests.*
- [x] **T37** Automatic refund for late or cancelled bookings. *Check: resold seat triggers exactly one refund.*
- [x] **T38** Payment webhook. *Check: bad signature rejected; duplicate and out-of-order events are safe.*
- [x] **T39** Checkout, success, failure and retry screens. *Check: demo payment succeeds and fails end to end.*

**Optional later:** connect Razorpay in place of the demo gateway, once test keys are available.

## Phase 10: Email and jobs
- [x] **T40** Inngest setup and booking expiry job. *Check: abandoned booking expires; paid one is settled.*
- [x] **T41** Email service and templates. **Key: SMTP.** *Check: a real test email arrives; names are escaped.*
- [x] **T42** Booking and payment confirmation emails with retries. *Check: email failure never affects the booking.*
- [x] **T43** Movie reminder emails. *Check: sent once, and not for cancelled bookings.*

## Phase 11: Admin dashboard
- [x] **T44** Admin layout and navigation. *Check: responsive and admin-only.*
- [x] **T45** Statistics API and overview page. *Check: totals match known data; refunds are excluded from revenue.*
- [x] **T46** Movie management pages (the TMDB import page is part of T17). *Check: full add, edit and delete flow.*
- [x] **T47** Cinema and screen pages with seat layout editor. *Check: saved layout matches the customer seat map.*
- [x] **T48** Showtime management page. *Check: overlap errors are shown clearly.*
- [x] **T49** Booking management with cancel and refund. *Check: refund updates booking, payment and seats.*
- [x] **T50** User management. *Check: the last admin cannot be demoted.*
- [x] **T51** Revenue report by date, movie and cinema. *Check: totals match the overview.*

## Phase 11b: Extra features
- [x] **T59** Customers cancel a paid booking for a refund, up to 2 hours before the show. *Check: refund once; refused when late or not theirs.*
- [x] **T60** Printable ticket with QR code, and staff check-in. *Check: a ticket cannot be used twice.*
- [x] **T61** Promo codes. *Check: limits hold under simultaneous use; the server alone sets the price.*
- [x] **T62** Movie reviews. *Check: only customers whose show has begun can review.*
- [x] **T63** Email when a paid booking is cancelled. *Check: sent once with the refunded amount, also when an admin cancels.*
- [x] **T64** Watchlist. *Check: private to each customer; adding twice keeps one entry; hidden films disappear.*
- [x] **T65** Add a booked show to a calendar. *Check: the file has the right time and special characters are escaped.*
- [x] **T66** Choose the best seats together. *Check: never picks taken seats or seats across an aisle.*
- [x] **T67** Download bookings as a spreadsheet file. *Check: admin only; names cannot run as formulas.*
- [x] **T68** Repeat a day's showtimes on the following days. *Check: busy, closed or past times are left out; running it twice adds nothing twice.*
- [x] **T69** Choose a city for showtimes. *Check: remembered on the next visit; a film not showing there says so.*
- [x] **T70** Cinema pages with everything showing there. *Check: closed cinemas and screens stay hidden.*
- [x] **T71** Similar movies on each film page. *Check: never the film itself or a hidden film.*
- [x] **T72** Email when booking opens for a film on the watchlist. *Check: sent once, and not for films that were already open when saved.*
- [x] **T73** Show how full a showtime is. *Check: unpaid holds count only until they end.*
- [x] **T74** Cancel a whole showtime. *Check: every customer is refunded and told once; the screen is free again; safe to repeat.*
- [x] **T75** Share a film. *Check: works with and without the sharing menu of the device.*
- [x] **T76** Best sellers of the week on the home page. *Check: counts only paid tickets of the last 7 days.*
- [x] **T77** Snacks with a booking. *Check: the server alone sets the price; promo codes and refunds stay correct.*
- [x] **T78** Staff hand over snacks. *Check: once per booking; collected snacks end the free cancellation.*
- [x] **T79** Changing seats keeps snacks and promo code. *Check: current prices apply; a code that has ended or is used up is dropped.*
- [x] **T80** Films showing on a chosen day. *Check: Indian day; cancelled shows and shows that have begun do not count.*
- [x] **T81** Report of how full shows are. *Check: only paid seats count; cancelled shows are left out.*
- [x] **T82** Announcement for every visitor. *Check: only administrators change it; an empty text removes it.*
- [x] **T83** Age ratings of films. *Check: imported from TMDB when known; adults-only films say so before booking.*
- [x] **T84** Find films by actor. *Check: from the cast list and the search box; hidden films stay hidden.*
- [x] **T85** Seats out of order. *Check: nobody can book one; tickets already sold are listed for staff.*
- [x] **T86** Email when a seat is free in a sold-out show. *Check: sent once; not for cancelled shows or shows that have begun.*
- [x] **T87** Offers for customers. *Check: only codes marked as public are shown, and only while they work.*
- [x] **T88** Show formats such as 3D and IMAX. *Check: seen before booking and on the ticket; fixed once someone has booked.*
- [x] **T89** Email asking for a review the day after the show. *Check: once for each film; not after a review or a cancelled booking.*
- [x] **T90** Help messages with answers from staff. *Check: private to each customer; answered once; the answer is emailed.*
- [x] **T91** Day plan of every screen. *Check: Indian day; includes shows that run past midnight and screens without shows.*
- [x] **T92** Recently viewed films. *Check: kept only on the device; can be cleared; works when storage is blocked.*
- [x] **T93** Cinema facilities and a map link. *Check: seen by customers; unknown facilities are refused.*
- [x] **T94** Spoken language and subtitles of a showtime. *Check: existing showtimes get the language of their film; fixed once someone has booked.*
- [x] **T95** Customers choose which emails they get. *Check: reminders and review requests stop; tickets and refunds are always sent.*
- [x] **T96** Promo codes with a minimum spend. *Check: refused below it, and dropped when snacks or seats are removed afterwards.*
- [x] **T97** Activity log of administrators. *Check: every admin change is recorded with who, what and when; refused changes are not.*
- [x] **T98** Narrow showtimes to a language and format. *Check: fields appear only when there is a choice; a pair without showtimes is explained.*
- [x] **T99** Star breakdown of the reviews. *Check: counts match the total and the average.*
- [x] **T100** Wheelchair spaces on the seat map. *Check: named for screen readers; never picked as best seats; chosen by staff only.*
- [x] **T101** Page about one customer for staff. *Check: administrators only; only paid bookings count as spent.*
- [x] **T102** Common questions written by staff. *Check: readable without signing in; only administrators change them.*
- [x] **T103** Narrow showtimes to a time of day. *Check: borders of each part of the day, in cinema time.*
- [x] **T104** Sort reviews by newest, highest or lowest. *Check: the order holds over pages; the field keeps the focus.*
- [x] **T105** Report a review. *Check: once per customer, never one's own; staff keep or remove it.*
- [x] **T106** Films a customer has seen. *Check: only paid shows that have begun; two bookings for one show count once.*
- [x] **T107** Wheelchair spaces on tickets and for staff at the door. *Check: ticket, emails, staff list and spreadsheet.*
- [x] **T108** Favourite cinemas. *Check: first in the cinema list and in showtimes; a damaged list breaks nothing.*
- [x] **T109** Helpful votes on reviews. *Check: one vote per customer, never for one's own; sorted over pages.*
- [x] **T110** Tell friends about a booking. *Check: the message never contains the booking reference.*
- [x] **T111** Download everything the site keeps about the customer. *Check: complete, and nothing about anyone else.*
- [x] **T112** Replies from the cinema under reviews. *Check: administrators only; gone when the review is rewritten.*
- [x] **T113** Seats show their full name, such as A1. *Check: the accessibility checker finds nothing on the seat map and in the layout editor.*
- [x] **T114** Find films suitable for an age. *Check: films without an age rating are left out, and the page says so.*
- [x] **T115** Promo codes for a first booking. *Check: once per customer, also with several unpaid bookings.*
- [x] **T116** Busiest days and times in the report of seats sold. *Check: Indian time; the parts add up to the total.*
- [x] **T117** Announcements that end by themselves. *Check: gone after their last Indian day.*
- [x] **T118** Vegetarian marks on snacks. *Check: nothing is claimed about snacks without a mark.*
- [x] **T119** Send the ticket email again. *Check: only for one's own paid, upcoming booking; a failure is reported.*
- [x] **T120** Block a customer. *Check: no new bookings or reviews; existing tickets and help keep working; never an administrator.*
- [x] **T121** Search in My bookings. *Check: film, cinema or reference; only one's own bookings.*
- [x] **T122** Sales of the last 7 days compared with the 7 days before. *Check: borders of both weeks; an empty week breaks nothing.*
- [x] **T123** Notes on showtimes. *Check: seen before and after booking; not copied to other days.*
- [x] **T124** All bookings for one showtime, for staff. *Check: works with search, status and download.*
- [x] **T125** Reminder on the home page to finish an unpaid booking. *Check: only while the seats are held; goes when the time is up.*
- [x] **T126** Films picked for the customer. *Check: from films seen or saved; never one already seen, nor one that cannot be booked.*
- [x] **T127** What each promo code brought in. *Check: only bookings that were paid and not cancelled.*
- [x] **T128** Reviews that give away the story stay closed. *Check: the reply of the cinema too; the keyboard opens them.*
- [x] **T129** How much of each snack was sold. *Check: only bookings that were paid and not cancelled.*
- [x] **T130** Find films by length. *Check: exactly 90 and 120 minutes; works with the other filters.*
- [x] **T131** Topics for help messages. *Check: staff can narrow the list; older messages keep working.*
- [x] **T132** Message about one cinema. *Check: seen before choosing seats there, and nowhere else.*
- [x] **T133** Reason for cancelling a paid booking. *Check: optional; staff read it in the list and the download.*
- [x] **T134** Search in the activity log. *Check: change, subject or administrator; works over pages.*
- [x] **T135** Films on the watchlist that can be booked now. *Check: cancelled shows and shows that have begun do not count.*
- [x] **T136** Withdraw a help message. *Check: only one's own, and only before it is answered.*
- [x] **T137** Best rated films first. *Check: films without a rating come last.*
- [x] **T138** Find cinemas by facility. *Check: together with the city; hidden when no cinema has any.*
- [x] **T139** Download the revenue of each day. *Check: the same numbers as on the page.*
- [x] **T140** Reviews with a chosen number of stars. *Check: pages and totals stay right.*
- [x] **T141** Search in customer messages. *Check: text, answer, name or email; together with the topic.*
- [x] **T142** Quiet showtimes for staff. *Check: only those of the next 48 hours that can still be booked.*
- [x] **T143** Warning before the showtimes run out. *Check: a week ahead; cancelled showtimes do not count.*
- [x] **T144** Refunds that have not gone through. *Check: named on the overview; gone once the refund is done.*
- [x] **T145** Phone number of a cinema. *Check: optional; a text that is not a number is refused.*
- [x] **T146** The customer's next film on the home page. *Check: only paid tickets for shows to come; the earliest one.*
- [x] **T147** Door list of a showtime. *Check: only paid seats, in order of the hall; prints without the menus.*
- [x] **T148** Copy a screen. *Check: the new screen has the same seats; also from a screen with showtimes.*
- [x] **T149** List only administrators or blocked customers. *Check: together with the search.*
- [x] **T150** Promo codes that start later. *Check: refused and not offered before the first day.*
- [x] **T151** Allergens of snacks. *Check: part of the name of the choice; nothing is claimed when not stated.*
- [x] **T152** Films of the next seven days from the home page. *Check: Indian days; leads to the films of that day.*
- [x] **T153** Films showing in a city. *Check: only open cinemas and shows to come; together with a day.*
- [x] **T154** Films without showtimes for staff. *Check: hidden films are listed apart; cancelled showtimes do not count.*
- [x] **T155** Showtimes of one film for staff. *Check: led to from the list of movies; together with the other filters.*
- [x] **T156** All reviews for staff. *Check: reported ones first to see; those without a reply can be listed and answered.*
- [x] **T157** The cinema's phone number and message on the ticket. *Check: only on paid tickets; the message only before the show.*
- [x] **T158** Repeat a whole week of showtimes. *Check: every show on its own weekday; copies that do not fit are left out.*
- [x] **T159** Start an answer from a common question. *Check: nothing that staff already wrote is lost.*
- [x] **T160** The customer's tickets on the page of a film. *Check: only paid tickets for shows to come of this film.*
- [x] **T161** Delete a promo code that nobody used. *Check: one that a booking refers to stays.*
- [x] **T162** Seen films that are not rated yet. *Check: hidden films are left out, because they cannot be rated.*
- [x] **T163** Repeating a week begins with the last planned days. *Check: the copies follow without a gap.*
- [x] **T164** Messages that wait for an answer. *Check: together with topic and search; gone once answered.*
- [x] **T165** Showtimes with enough free seats. *Check: offered only when some showtime is nearly full.*
- [x] **T166** Customers who spent the most. *Check: only paid bookings that were not cancelled.*
- [x] **T167** Past and cancelled bookings apart. *Check: every booking is in exactly one list.*
- [x] **T168** Search in the common questions. *Check: question and answer; says when nothing matches.*
- [x] **T169** Who has not arrived yet, on the door list. *Check: counts seats; prints what is shown.*
- [x] **T170** Bookings for the shows of one day, for staff. *Check: Indian days; also in the download.*
- [x] **T171** Snacks still to hand over. *Check: only paid bookings; gone once handed over.*
- [x] **T172** How many people saved each film. *Check: most wanted first; works with search and state.*
- [x] **T173** Move the last day of a promo code. *Check: never before its first day; the discount stays.*
- [x] **T174** Search in the reviews for staff. *Check: film, customer or text; together with the chosen list.*
- [x] **T175** Sort the watchlist. *Check: by rating or title; works with films that can be booked.*
- [x] **T176** Quick dates for the revenue report. *Check: whole months, also over the new year.*
- [x] **T177** Seen films with the best rated first. *Check: the customer's own stars; films without come last.*
- [x] **T178** When a show ends. *Check: before choosing seats and on the ticket, in cinema time.*
- [x] **T179** Clear all chosen seats at once. *Check: the keyboard focus is not lost.*
- [x] **T180** Narrow the showtimes of one cinema. *Check: time, language, format and free seats, as on the page of a film.*
- [x] **T181** Quick dates for the report of seats sold. *Check: also the seven days to come.*
- [x] **T182** Changes by administrators on one day. *Check: Indian days; together with the search.*
- [x] **T183** Films by format, such as IMAX. *Check: one show must fit the format, city and day together.*
- [x] **T184** How many films each cinema shows. *Check: each film once; only shows that can be booked.*
- [x] **T185** The customer's own review beside a film they have seen. *Check: nobody else's text; leads to changing it.*
- [x] **T186** Films with missing details, for staff. *Check: poster, age rating or description; says which.*
- [x] **T187** Delete a snack that nobody ordered. *Check: one that a booking refers to stays.*
- [x] **T188** People waiting for a seat, for staff. *Check: counted for each showtime.*
- [x] **T189** Remove films on the watchlist page. *Check: an emptied page leads to the one before; the focus is not lost.*
- [x] **T190** The reviews a customer wrote, for staff. *Check: only theirs, the latest first.*
- [x] **T191** Share a cinema. *Check: leads to its own page.*
- [x] **T192** Showtimes by subtitles. *Check: also those without; hidden when all are the same.*
- [x] **T193** Snack names stay readable on phones. *Check: no word is split at 375 px.*
- [x] **T194** Films that start soon on the home page. *Check: only those with free seats, in the customer's city.*
- [x] **T195** Clear every film filter at once. *Check: the order stays; the focus is not lost.*
- [x] **T196** Search in the door list. *Check: by seat, name and reference, also with only missing seats.*
- [x] **T197** Revenue compared with the days before. *Check: a running period is compared with the same part of the one before.*
- [x] **T198** Change the prices of many showtimes at once. *Check: booked seats keep their price; started and cancelled shows are left alone.*
- [x] **T199** Rate a film from its ticket. *Check: only after the show, and only while the film is on the site.*
- [x] **T200** More films of a genre or language from a film page. *Check: each link opens the filtered list.*
- [x] **T201** Door list one click from the overview and the day plan. *Check: opens the list of that showtime.*
- [x] **T202** Why customers cancelled, for staff. *Check: only bookings with a reason, also in the download.*
- [x] **T203** Titles suggested while typing in the film search. *Check: one request after a pause; the search works without them.*
- [x] **T204** When the next show starts at each cinema. *Check: only shows that can still be booked count.*
- [x] **T205** Showtimes at favourite cinemas only. *Check: offered only when it changes something.*
- [x] **T206** New customers of the week on the overview. *Check: compared with the week before, without administrators.*
- [x] **T207** Raise or remove the limit of a promo code. *Check: a used-up code works again.*
- [x] **T208** Cancel a whole day at one cinema. *Check: everyone is refunded; other days, cinemas and started shows stay.*
- [x] **T209** What each person owes when a booking is shared. *Check: the shares cover the total; one seat alone has no share.*
- [x] **T210** Reviews by their number of stars, for staff. *Check: works together with the list and the search.*
- [x] **T211** Newest users first. *Check: administrators are no longer put first.*
- [x] **T212** How many days until the next film. *Check: counted in the days of the cinema.*
- [x] **T213** Copy a showtime to another time. *Check: everything is filled in; a hidden film or closed screen must be chosen again.*
- [x] **T214** The next showtime of each film on the watchlist. *Check: only shows that can still be booked count.*
- [x] **T215** Search the films you have seen. *Check: works together with the sorting and the films not rated yet.*
- [x] **T216** The share of the revenue of each film, cinema and day. *Check: the shares add up to the whole.*
- [x] **T217** How many seats each screen and cinema has, for staff. *Check: a screen without seats says 0.*
- [x] **T218** How long each customer message has been waiting. *Check: answered messages say nothing.*
- [x] **T219** Find a cinema by its name or address. *Check: works together with the city and the facility.*
- [x] **T220** Other showtimes of the film when one is sold out. *Check: only shows in the same city with free seats, the nearest in time first.*
- [x] **T221** Promo codes by state, for staff. *Check: every state can be chosen, also one that no code has.*
- [x] **T222** Copy a promo code or booking reference. *Check: a browser that refuses is explained.*
- [x] **T223** What customers think of each film, for staff. *Check: films without reviews come last in both orders.*
- [x] **T224** How many showtimes and cinemas a film has, and the lowest price. *Check: counts the chosen city; sold-out shows give no price.*
- [x] **T225** Day plan of one cinema. *Check: the cinema stays chosen on other days.*
- [x] **T226** Download the revenue of each film and cinema. *Check: names with commas, or that look like formulas, are safe.*
- [x] **T227** The genre and cinema a customer chooses most. *Check: only from paid shows that have begun, and not before the second time.*
- [x] **T228** Find a film among the showtimes of a cinema. *Check: offered only when the cinema shows several films.*
- [x] **T229** Search the watchlist by title. *Check: works together with the sorting and the films that can be booked.*
- [x] **T230** What an average booking and ticket bring in. *Check: rounded to whole paise; follows the chosen dates.*
- [x] **T231** Print the day plan. *Check: every show once with its full title, in order of time; also for one cinema.*
- [x] **T232** A note about a customer, for staff. *Check: only administrators see it on the site; it is part of the customer's own data.*
- [x] **T233** Choose the order of the common questions. *Check: the Help page follows it; a new question comes last.*
- [x] **T234** Narrow showtimes to a price. *Check: offered only when prices differ; a choice from another city does not hide anything.*
- [x] **T235** Sort films by length. *Check: the shortest first, also with other filters.*
- [x] **T236** Large ticket code for the door. *Check: the screen stays on only while it is open; not for used or past tickets.*
- [x] **T237** Other showtimes from a cancelled or expired booking. *Check: only while the film has a page.*
- [x] **T238** Sort snacks by what was sold or earned. *Check: equal ones stay in order of name; the choice stays after a change.*
- [x] **T239** When the last showtime of a film is. *Check: follows the chosen city; one showtime alone says nothing more.*
- [x] **T240** How many showtimes and films a cinema has, and the lowest price. *Check: sold-out shows give no price.*
- [x] **T241** How many seats are sold on a day, on the day plan. *Check: follows the chosen cinema; also on paper.*
- [x] **T242** The best day in the revenue. *Check: only when there are several days to compare.*
- [x] **T243** Sort promo codes by what they brought in or how often they were used. *Check: works together with the state.*
- [x] **T244** Films whose last showtime is within three days. *Check: only showtimes that can be booked count.*
- [x] **T245** Sort the reviews for staff by the lowest or oldest first. *Check: works together with the list, the search and the stars.*
- [x] **T246** A link that opens one common question. *Check: the answer is open and in view; an unknown one changes nothing.*
- [x] **T247** Download the report of seats sold. *Check: names with commas are safe; a film without seats does not break it.*
- [x] **T248** Door list that keeps itself up to date. *Check: the search and the choice stay while it renews.*
- [x] **T249** Clear every choice for the showtimes at once. *Check: only offered when something is chosen; the focus is not lost.*
- [x] **T250** What is already planned on a screen while adding or changing a showtime. *Check: follows the chosen screen and day; leaves out the showtime being changed.*
- [x] **T251** Films seen in one year. *Check: years begin and end at midnight in India; one year alone is not a choice.*
- [x] **T252** The present time on the plan of today. *Check: only today; also said to screen readers.*
- [x] **T253** Let the site choose a film. *Check: keeps to the search and the filters, across all pages.*
- [x] **T254** Until when a paid booking can be cancelled. *Check: the exact day and time; nothing is promised once it is too late.*
- [x] **T255** Time left to pay in the list of bookings. *Check: the list renews when the time is up.*
- [x] **T256** How many paid bookings a customer cancelled, for staff. *Check: showtimes cancelled by the cinema and unpaid bookings do not count.*
- [x] **T257** How many days until a film comes out. *Check: by the calendar in India; nothing for films that are out.*
- [x] **T258** Revenue by weekday. *Check: only when there are several days; the days of a weekday are added up.*
- [x] **T259** Search box in line with the fields beside it, on the watchlist and the films seen. *Check: the lower edges are level.*
- [x] **T260** List only vegetarian snacks while booking. *Check: snacks already chosen stay in the list; the choice is only offered when the menu has both kinds.*
- [x] **T261** Snacks to prepare for a showtime, on the door list. *Check: only paid bookings whose snacks were not handed over count, and equal snacks are added up.*
- [x] **T262** Long reviews stay short until opened. *Check: only long ones get the button, and it says whether the review is open.*
- [x] **T263** How many showtimes of each film can still be booked, for staff. *Check: past and cancelled ones do not count.*
- [x] **T264** How many seats of each type are free, below the seat map. *Check: the numbers follow the map when a seat is taken.*
- [x] **T265** Today and tomorrow marked among the days of the showtimes. *Check: by the calendar in India, on the pages of films and cinemas.*
- [x] **T266** Characters left while writing a long text. *Check: only near the limit; also when staff insert a text that is too long.*
- [x] **T267** Films with the fewest showtimes first, for staff. *Check: hidden films come last.*
- [x] **T268** When the customer last saw a film, on its page. *Check: only paid shows that have begun count.*
- [x] **T269** How long customers wait for an answer on average, for staff. *Check: only answers of the last 30 days count.*
- [x] **T270** The list of films for staff fits on a laptop again, with the number of showtimes on their button. *Check: nothing is cut off at 1280 pixels.*
- [x] **T271** How long an answer takes on average, for customers who write. *Check: the same number as staff see, and nothing before the first answer.*
- [x] **T272** How many bookings match the filters and what was paid for them, for staff. *Check: every page counts, and cancelled bookings bring nothing.*
- [x] **T273** Until when the showtimes of each cinema are planned, for staff. *Check: cancelled and past showtimes do not count.*
- [x] **T274** The share of reviews with 4 or 5 stars. *Check: only shown from 5 reviews on.*
- [x] **T275** Warning before booking a show that is too close to be cancelled. *Check: only within 2 hours of the start.*
- [x] **T276** Remember how many seats together a customer chose last. *Check: kept on the device, and a wrong value is ignored.*
- [x] **T277** How much of the revenue is snacks, for staff. *Check: only bookings whose money was kept.*
- [x] **T278** Sort cinemas by the number of films or the next show. *Check: favourites stay first, and cinemas without shows come last.*
- [x] **T279** Customers without a paid booking, for staff. *Check: refunded and unpaid bookings do not count, and administrators are left out.*
- [x] **T280** Share the chosen seats with a friend. *Check: the link opens the showtime with the same seats, as far as they are free.*
- [x] **T281** Tell staff on the overview how many films have no showtimes. *Check: the number matches the list of films it leads to.*
- [x] **T282** Latest good reviews on the home page. *Check: no spoilers, no reported reviews, first names only.*
- [x] **T283** Showtimes of today and tomorrow with one click, for staff. *Check: days follow the calendar in India.*
- [x] **T284** Add every coming film to the calendar at once. *Check: only paid bookings, also those on later pages.*
- [x] **T285** Download the activity of administrators as a spreadsheet. *Check: the same search and day as the list, and a list that is too long is refused.*
- [x] **T286** Share the films on the watchlist. *Check: a link to each film, and only the films that are listed.*
- [x] **T287** Download the users as a spreadsheet, for staff. *Check: the same search, group and order as the list, for administrators only.*
- [x] **T288** Mark films that came out in the last 14 days as new. *Check: days follow the calendar in India, and films still to come are not marked.*
- [x] **T289** Nearly full showtimes on the overview, for staff. *Check: only showtimes of the next 7 days that can still be booked, the fullest first.*
- [x] **T290** Book more seats for the same showtime from the ticket. *Check: only paid bookings before the show starts.*
- [x] **T291** Films seen most often first. *Check: two bookings for one show are one visit.*
- [x] **T292** What was refunded, in the revenue report. *Check: by the day of the refund, and only money that went back.*
- [x] **T293** Sort films by what viewers here think. *Check: films without a review come last.*
- [x] **T294** How many people have arrived for each show of today, on the overview. *Check: cancelled bookings do not count.*
- [x] **T295** Films with a minimum rating. *Check: kept in the address, and films without a rating are left out.*
- [x] **T296** How many people saved a film, on its page. *Check: only from two people on, so that nobody sees only themselves.*
- [x] **T297** Undo a check-in that was a mistake, for staff. *Check: the ticket works again, and the change is in the activity.*
- [x] **T298** How many days an offer still lasts. *Check: days follow the calendar in India.*
- [x] **T299** Emptiest films and cinemas first in the report of seats sold. *Check: the download has the same order, and the dates are kept.*
- [x] **T300** Films the customer has not seen yet. *Check: only for customers who are signed in, and only paid shows that have begun count as seen.*
- [x] **T301** The snacks of last time with one click. *Check: only snacks of the customer's own latest paid booking that are still on the menu, saved in one request.*
- [x] **T302** Check tickets in from the door list. *Check: every seat of the booking changes, the search stays, a refusal is explained, and the button is not printed.*
- [x] **T303** What viewers here think, at the top of a film's page. *Check: the average and number of reviews, nothing without any, and the link leads to the reviews.*
- [x] **T304** What each type of seat brings in. *Check: only money that was kept, at the price of each seat.*
- [x] **T305** Links from a ticket to its film and cinema. *Check: only while the film and the cinema have a page.*
- [x] **T306** Take a promo code off an unpaid booking. *Check: the full price is back, only the owner can do it and only before paying.*
- [x] **T307** Bookings of one cinema, for staff. *Check: also in the download and together with the other filters.*
- [x] **T308** What people who saw a film also saw, on its page. *Check: only paid shows that have begun, only films that at least two of these people saw, the most seen first.*
- [x] **T309** How full the shows of each format are, in the report of seats sold. *Check: 2D, 3D and IMAX apart, and nothing with a single format.*
- [x] **T310** What the customer paid for the films they have seen. *Check: tickets and snacks after promo codes, without refunded bookings, and in line with the filters.*
- [x] **T311** Where the customer sits in the hall, from the ticket. *Check: only their own seats are marked, the row is also said in words, and it fits a phone.*
- [x] **T312** How early customers book, in the revenue report. *Check: whole Indian days between paying and the show, only money that was kept.*
- [x] **T313** Add the day a film comes out to the calendar. *Check: a whole day in any time zone, and only for films that are not out yet.*
- [x] **T314** Which snacks sold in the chosen dates, in the revenue report. *Check: the same money as the sum of the snacks, the highest first.*
- [x] **T315** Turn off the emails about films on the watchlist. *Check: nobody who turned them off gets one, everybody else still does, and the email says how.*
- [x] **T316** Rate a film right in the list of films you have seen. *Check: a review written in the meantime keeps its text, and a failure can be tried again.*
- [x] **T317** Download the showtimes as a spreadsheet. *Check: the same filters as the list, every page of it, and only for administrators.*
- [x] **T318** Find showtimes that are over by a chosen hour. *Check: Indian time, also for shows that end or begin after midnight.*
- [x] **T319** How many customers are new and how many had booked before, in the revenue report. *Check: each customer counts once, and only money that was kept.*
- [x] **T320** Read only the reviews with a text. *Check: together with a number of stars, with the right number of pages, and the average stays that of all reviews.*
- [x] **T321** Find showtimes with a free wheelchair space. *Check: not when it is taken, held or out of order, and only offered when it makes a difference.*
- [x] **T322** How full the shows in each language are, in the report of seats sold. *Check: only when there are several languages, the fullest first.*
- [x] **T323** Mark the films on the watchlist that the customer has already seen. *Check: only paid shows that have begun, and only their own.*
- [x] **T324** How many ticket holders came, in the report of seats sold. *Check: only shows that are over, without cancelled bookings.*
- [x] **T325** The cinema's reply and the helpful votes with the own reviews in the films seen. *Check: only for the own review, and nothing when there is none.*
- [x] **T326** Download the promo codes as a spreadsheet, for staff. *Check: the codes of the list with its state and order, and the same numbers.*
- [x] **T327** What promo codes saved the customer, with the films seen. *Check: the same films as the amount paid, and nothing without a discount.*
- [x] **T328** Revenue by format, for staff. *Check: only money that was kept, adds up to the revenue, and only with several formats.*
- [x] **T329** Find cinemas by the format of their films, such as IMAX. *Check: only shows that can still be booked, together with the other choices.*
- [x] **T330** Mark the snack that customers choose most. *Check: only paid bookings of the last 30 days, and none before anything was sold.*
- [x] **T331** Sort the watchlist by the next show. *Check: only shows that can be booked, films without one last.*
- [x] **T332** Download the films as a spreadsheet, for staff. *Check: the same filters and order as the list, every page of it, and only for administrators.*
- [x] **T333** Films that most people want to see first. *Check: by the number of watchlists, without showing whose.*
- [x] **T334** Revenue by city, for staff. *Check: adds up to the revenue, and only with several cities.*
- [x] **T335** Remember that a customer wants only vegetarian snacks. *Check: on this device only, and the menu is never empty because of it.*
- [x] **T336** Find films by the year they came out. *Check: the first and the last day of the year count, and only years that have a film are offered.*
- [x] **T337** Customers who have not been back for 90 days, for staff. *Check: only those who came before, without anyone who has a ticket for a coming show.*
- [x] **T338** Leave out showtimes that are sold out. *Check: one free seat is enough, and it can be cleared like every choice.*
- [x] **T339** How full each screen is, in the report of seats sold. *Check: only when a cinema has several screens, in the chosen order.*
- [x] **T340** Only films the customer has not seen, on the watchlist. *Check: together with the other choices, and none left is explained.*
- [x] **T341** The lowest price at each cinema, and the cheapest first. *Check: sold-out showtimes do not count, and a cinema without a price comes last.*
- [x] **T342** Revenue by language, for staff. *Check: the best first, without refunds, and only with several languages.*
- [x] **T343** Films showing today or tomorrow with one click, on the page of films. *Check: by the day in India, and the chosen day is marked.*
- [x] **T344** How many messages wait for an answer on each topic, for staff. *Check: also while the list is narrowed, and answered ones do not count.*
- [x] **T345** The watchlist by genre. *Check: only genres of saved films are offered, and it works with the other choices.*
- [x] **T346** Download the own bookings as a spreadsheet. *Check: every booking, the latest show first, and a failure is explained.*
- [x] **T347** Download the reviews as a spreadsheet, for staff. *Check: with the list, search and order that are chosen, and only for administrators.*
- [x] **T348** Mark the showtimes with the lowest price of a day. *Check: not when all cost the same, and never one that is sold out.*
- [x] **T349** Download the door list as a spreadsheet, for staff. *Check: only the seats that the search leaves, with those checked in here.*
- [x] **T350** Find films by what the cinema offers, such as wheelchair access. *Check: together with the city, day and format, and only shows that can be booked.*
- [x] **T351** Download the customer messages as a spreadsheet, for staff. *Check: with the topic, search and state that are chosen, and only for administrators.*
- [x] **T352** How many films of each genre the customer has seen. *Check: a film seen twice counts once, and one genre alone is not listed.*
- [x] **T353** At what time of day customers pay, for staff. *Check: by the clock in India, without refunds, in the order of the day.*
- [x] **T354** Search the reviews of a film. *Check: the pages match what was found, and the totals stay about every review.*
- [x] **T355** Only the favourite cinemas in the list of cinemas. *Check: offered only when it changes something, and no match is explained.*
- [x] **T356** The bookings that used a promo code, for staff. *Check: one click from the list of codes, also in the spreadsheet, and with the other filters.*
- [ ] **T357** From when a ticket can be checked in, on the ticket. *Check: 4 hours before as at the door, with the day when it is another one, and only until the show starts.*
- [ ] **T358** Search the promo codes, for staff. *Check: in any case of letters, together with the state, and none is explained.*
- [ ] **T359** Only films with a trailer. *Check: together with the other filters, and cleared with them.*
- [ ] **T360** The watchlist with the shortest film first. *Check: equal ones by title.*

## Phase 12: Testing and security
- [x] **T52** Full customer and admin journeys in a browser. *Check: findings fixed and rerun.*
- [x] **T53** Security review and dependency audit. *Check: findings fixed or documented.*
- [x] **T54** Accessibility and responsive review. *Check: main flows work by keyboard and at three widths.*

## Phase 13: Finalization
- [x] **T55** Demo data seed script. *Check: works on an empty database and refuses production.*
- [x] **T56** Production configuration and bundle optimization. *Check: production build runs locally.*
- [x] **T57** Deployment guide and final README. *Check: setup steps followed from a fresh clone.*
- [x] **T58** Final regression run. *Check: all tests, lint and builds pass.*
