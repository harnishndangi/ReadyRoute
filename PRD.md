ReadyRoute Website: Product Requirements Document
Version 1.0 · Draft for review · 19 December 2026 · Singularity 2.0, PS-01 (Golden-Hour Ambulance Routing, Mumbai)
1. Document control
Item	Detail
Product	ReadyRoute web platform (dispatch, crew, hospital and admin views)
Status	Draft for review
Related documents	Pitch deck ReadyRoute_Singularity2_Submission_v2.pptx; issues list (data, cooperation, legal)
Approvals needed	Product lead (owner); clinical lead (rules and capability matrix, pending); legal review (privacy and liability, pending)
Note on targets	Numbers marked as targets are design goals to be validated in the pilot. They are not measured results.
2. Summary
ReadyRoute helps ambulance crews and dispatchers choose the hospital that can treat the patient now, not simply the nearest one. It routes the ambulance, pre-alerts the chosen hospital, and keeps a full audit trail. It is decision support: crews and clinicians keep final authority at every step.
The platform solves two gaps named in the problem statement: no live view of hospital readiness, and no advance notice to the receiving hospital. Each recommendation shows how current its data is, so no one has to trust stale numbers without knowing it.
3. Goals and non-goals
Goals
• G1: Recommend an eligible hospital for each incident within 2 seconds of the data being submitted (target).
• G2: Show the data tier (Live, Reported or Estimated) behind every recommendation.
• G3: Send hospitals a pre-alert containing only the minimum data they need.
• G4: Keep the crew working when connectivity drops during transport.
• G5: Record every recommendation, decision, override and readiness change in an append-only audit log.
Non-goals for version 1
• Replacing 108 call handling or an existing computer-aided dispatch system.
• Storing patient medical records or making any clinical diagnosis.
• Live integration with hospital information systems in the demo (the pilot may add it).
• Fleet management, billing, or family tracking beyond destination and ETA.
4. Scope and phases
Phase	Scope	Exit criteria
MVP (18-hour hackathon build)	Pages P01 to P08, basic audit log (P14), simulated hospital feed, one cardiac incident demonstrated end to end	Demo script in section 16 passes
Pilot (after approvals)	3 to 5 hospitals in one zone; shadow mode for about one month, then live use; Tier 1 and Tier 2 feeds; pages P09 to P11, P13, P14 (full), P16	Clinical lead signs off rules; hospitals sign MoUs; written approval for live use
Scale	More zones and cities; family view (P15); analytics; city configuration	Pilot metrics meet targets in section 14
5. Users and roles
Role	Who they are	Primary goal	Main tasks	Primary device
Ambulance crew	EMTs and drivers on 108 or private vehicles	Reach the right hospital quickly	View recommendation and route; accept or override; set patient status	Phone or rugged tablet
Dispatcher	Control-room staff at 108 or a private operator	Assign the right destination	Watch the board; review and confirm recommendations; merge duplicate calls	Desktop, 1280 px or wider
Hospital staff	Duty doctor or nurse in charge	Be ready when the patient arrives	Update readiness; set intake open or closed; acknowledge pre-alerts	Desktop or tablet
Clinical lead	Senior doctor or governance group member	Keep matching rules safe and correct	Approve capability matrix and rules; review overrides and replays	Desktop
Platform admin	Pilot operations team	Keep the system running and compliant	Onboard hospitals and operators; monitor feeds; manage roles and audit	Desktop
Family viewer	Relative of the patient	Know the destination and ETA	View destination and ETA through a time-limited link (later phase)	Phone browser
Permissions summary
Capability	Dispatcher	Crew	Hospital	Clinical lead	Admin
View dispatch board	Yes	No	No	Read only	Read only
Confirm recommendation	Yes	No	No	No	No
Accept or override	No	Yes	No	No	No
Update own hospital readiness	No	No	Yes	No	No
Set own hospital intake open or closed	No	No	Yes	No	No
Acknowledge pre-alerts	No	No	Yes	No	No
Edit capability matrix	No	No	Own hospital, pending sign-off	Approve	No
Approve matching rules	No	No	No	Yes	No
View audit log	Own incidents	No	Own hospital	Yes	Yes
Manage users and roles	No	No	No	No	Yes
Hospital users see only their own hospital’s data. No role can edit or delete audit entries.
6. Information architecture
The site has 16 pages in full scope, grouped by area. Pages marked MVP are built for the hackathon.
Area	Pages
Public	P01 Landing (MVP)
Sign-in	P02 Login and role selection (MVP)
Dispatch	P03 Dispatcher board (MVP); P04 Incident detail (MVP)
Crew	P05 Crew incident view (MVP); P06 Override form (MVP)
Hospital	P07 Readiness dashboard (MVP); P08 Incoming pre-alerts (MVP)
Clinical	P09 Capability matrix; P10 Rules and thresholds; P11 Replay and shadow review
Admin	P12 Hospital and operator onboarding; P13 Data-feed health; P14 Audit log (basic in MVP); P16 Settings
Family	P15 Family status view
After sign-in, each role lands on its home page: dispatcher on P03, crew on P05, hospital on P07, clinical lead on P10, admin on P13.
7. MVP page specifications
P01 Landing
• Purpose: explain the problem and the approach, and collect pilot interest.
• Layout: one-sentence statement of the problem; three short steps (match, route, pre-alert); pilot request form with name, organisation, role and city.
• Rules: the form must never ask for patient data.
• Acceptance: the form confirms submission; the page loads within 3 seconds on a 4G connection (target).
P02 Login and role selection
• Crew: phone number and one-time code. Hospital, dispatcher, clinical lead and admin: email and password. Single sign-on is a later addition.
• MVP: one demo account for each role.
• Sessions: crew sessions last a full shift; dispatcher and hospital sessions end after 15 minutes of inactivity.
• Errors use one generic message. The page never says whether an account exists.
• Acceptance: each role reaches its home page; wrong credentials show the generic message.
P03 Dispatcher board
• Layout: an incident queue on the left (sorted by severity, then time; filter by status and zone); a map in the centre showing ambulances and hospitals; an incident summary on the right. A top bar shows connection status, last update time, and counts of hospitals by data tier.
• Map pins: each hospital pin carries its tier label as text, not colour alone.
• Actions: open an incident; confirm a recommendation; reassign; merge duplicates.
• States: empty queue (‘No open incidents’); feed-offline banner; loading placeholders.
• Acceptance: changes appear within 5 seconds (target); the selected incident never moves while the list updates; every control works with the keyboard.
P04 Incident detail
• Shows: emergency type, severity, location, patient count (no name), the recommended hospital with ETA and one-sentence reason, the two ordered backups, the list of excluded hospitals with reasons, and the event timeline.
• Actions: confirm and send to crew; choose another hospital (a reason is required); mark as duplicate; request re-evaluation; close with an outcome.
• Acceptance: every action appears in the audit log; the excluded list gives a reason for each hospital.
P05 Crew incident view (mobile)
• Single column with 16 px side margins. The top shows the incident ID and status.
• Main block: destination hospital name, distance and ETA in large type. A route button opens the map.
• Second block: one line explaining the choice, and the data tier.
• Patient status control (large segmented buttons): Stable, Unstable, Arrest. Unstable or Arrest triggers critical override logic (section 10.6).
• Sticky bottom bar: Accept (primary) and Override (secondary).
• Offline banner: ‘Offline. Using saved route. Last synced 14:32.’
• Acceptance: accepting takes two taps or fewer; text is at least 16 px; the bottom bar never covers content; the screen works from cached data.
P06 Override form
• Reason (required): Road blocked; Hospital refused or closed; Patient preference; Already diverted; Crew clinical judgement; Other.
• Optional note, up to 140 characters.
• Alternative hospital chosen from the ranked list, or from the full list of hospitals.
• Offline: the override is queued and sent on reconnection.
• Acceptance: submission is blocked without a reason; the override is logged with time, user, and the previous recommendation; the dispatcher is notified.
P07 Hospital readiness dashboard
• Top: intake switch labelled Accepting or Not accepting. Switching to Not accepting asks for confirmation.
• Last-updated time and freshness label on every card.
• Cards for each resource: ICU beds (count with plus and minus), cardiology on duty (yes or no), cath lab (available or busy), CT and neurology, trauma team, operating theatre, ventilators, blood units by group, obstetric theatre.
• Values pre-filled from the last update. One button, ‘Still correct’, confirms all values and refreshes the timestamp.
• Stale data (over 30 minutes) shows the label ‘Needs update’.
• Acceptance: a full confirmation takes one tap; an intake change reaches the matching engine within 10 seconds (target).
P08 Incoming pre-alerts
• List sorted by ETA, showing case ID, condition category, ETA countdown, required resources and ambulance ID.
• Actions: Acknowledge, Preparing, Ready, Unable to receive (with reason: no bed, no specialist, no equipment, other).
• New pre-alerts raise an audible and visual alert.
• If no acknowledgement arrives within 2 minutes, the dispatcher is alerted. The system does not divert automatically.
• Acceptance: a new pre-alert appears within 5 seconds (target); each state is shown as text; acknowledging takes one tap.
P14 Audit log (basic, MVP)
• Read-only list with filters for date, incident ID, event type and role.
• Export to CSV for admins and clinical leads.
• Acceptance: every event type in section 9 (FR-70) is visible.
Later pages (summary)
Page	Purpose	Key elements
P09 Capability matrix	Record what each hospital can treat	Capability by emergency type; verified-by and verified-at; sign-off status
P10 Rules and thresholds	View and approve matching rules	Rule versions; proposed changes; approval history
P11 Replay and shadow review	Check rules against past cases and live shadow output	Disagreements between the system and actual outcomes; clinician notes
P12 Onboarding	Add hospitals and operators	Forms, MoU status, feed setup
P13 Data-feed health	Monitor each hospital’s data feed	Last received, tier, error counts
P15 Family status	Show destination and ETA to a relative	Hospital name, ETA; no clinical detail; link expires
P16 Settings	Roles, language, notifications, retention	Notification preferences; retention settings
8. Key user flows
Flow A: cardiac incident, end to end (demo)
1.  Dispatcher creates an incident: type cardiac, severity unstable, location, one patient.
2.  The system returns a recommendation (Hospital B), two backups, and the excluded hospitals with reasons.
3.  Dispatcher confirms. The crew receives the job.
4.  Crew accepts. A pre-alert is sent to Hospital B.
5.  Hospital acknowledges, then marks Preparing and Ready.
6.  Crew updates status; the ETA refreshes every 30 seconds.
7.  Arrival is recorded. Dispatcher closes the incident with an outcome. The audit log shows the full sequence.
Flow B: hospital closes intake
1.  Hospital switches intake to Not accepting.
2.  Active incidents are re-evaluated.
3.  Dispatcher and crew see a banner with the new recommendation.
4.  Crew accepts the new recommendation or overrides with a reason.
Flow C: crew override
1.  Crew selects Override and chooses a reason.
2.  Crew picks an alternative hospital from the ranked list.
3.  Dispatcher confirms. The override and both recommendations are logged.
Flow D: connection lost in a tunnel
1.  The crew app shows the offline banner and keeps using the cached route and hospital list.
2.  Any override is queued on the device.
3.  On reconnection, queued actions are sent. Hospital status comes from the server; the crew’s choice is kept as a separate event.
Flow E: patient deteriorates
1.  Crew sets status to Arrest.
2.  The system suggests the nearest hospital that can stabilise the patient, labelled as a critical override.
3.  After stabilisation, the system re-evaluates for definitive care.
9. Functional requirements
Priority: M = must have for MVP; S = should have; L = later phase.
ID	Requirement	Priority
Matching		
FR-01	Compute eligible hospitals from emergency type and the readiness gate (section 10)	M
FR-02	Rank eligible hospitals by travel ETA plus expected wait; break ties by distance, then by data confidence	M
FR-03	Return one recommendation and two ordered backups	M
FR-04	List every excluded hospital with a plain-language reason	M
FR-05	Estimated (Tier 3) data cannot satisfy the gate for automatic selection; it needs dispatcher confirmation	M
FR-06	Apply critical override for Unstable or Arrest status	M
FR-07	Re-evaluate on the triggers listed in section 10.5	M
FR-08	Do not change the recommendation within 60 seconds of crew acceptance, unless a safety trigger applies	S
Routing		
FR-10	Route from ambulance to chosen hospital using OSRM	M
FR-11	Apply a time-of-day traffic factor (simulated in MVP)	M
FR-12	Remove road closures only after verification (two reports or dispatcher confirmation)	S
FR-13	Show an ETA range when uncertainty is high	S
Readiness		
FR-20	Store each readiness value with its tier, timestamp and source	M
FR-21	Let hospital staff update readiness in three taps or fewer	M
FR-22	Downgrade a tier when data is stale (Tier 1 after 5 minutes of silence; Tier 2 after 45 minutes)	M
FR-23	Show a freshness indicator on all hospital data	M
FR-24	Accept the simulated feed in the documented schema	M
Pre-alert		
FR-30	Send a pre-alert when the crew accepts, containing only the fields in section 10.7	M
FR-31	Track hospital states: Sent, Acknowledged, Preparing, Ready, Unable to receive	M
FR-32	Alert the dispatcher if there is no acknowledgement within 2 minutes; never divert automatically	M
FR-33	Refresh pre-alert ETA every 30 seconds while the incident is active	M
Crew and overrides		
FR-40	Accept, override with a mandatory reason, and update patient status	M
FR-41	Queue crew actions while offline and send them on reconnection	M
FR-42	Cache the route and hospital list on the device	M
Incidents		
FR-50	Create incidents with type, severity, location and patient count	M
FR-51	Flag possible duplicates within 300 metres and 10 minutes; allow merge or dismiss	S
FR-52	Close incidents with an outcome: arrived, diverted or cancelled	M
Notifications		
FR-60	Push notifications to crew and hospital devices, with SMS fallback	S (in-app only in MVP)
Audit		
FR-70	Log every recommendation, acceptance, override, readiness change and pre-alert event, with actor, time and data tier	M
FR-71	The audit log is append-only; no role can edit or delete entries	M
Access and privacy		
FR-80	Enforce role-based access; hospital users see only their own hospital	M
FR-81	Admins assign roles	S
FR-90	Dispatcher board and pre-alerts show no name, address, phone number or ID	M
FR-91	Record consent before any family link is issued	L
Language		
FR-100	English for MVP; Hindi and Marathi for crew and family screens in the pilot	S
10. Matching rules
The clinical content in this section is a proposal. The clinical lead must validate it before any live use.
10.1 Inputs
Emergency type and severity; incident location; the hospital capability matrix; readiness values with tier and timestamp; travel ETA from routing; expected wait from the feed (Tiers 1 and 2) or from history (Tier 3).
10.2 Eligibility gate by emergency type (proposed)
Emergency	Required to be eligible
Cardiac	Cardiology on duty; ICU bed free; cath lab available or PCI capability confirmed
Stroke	CT available; neurology on duty; stroke or neuro bed free
Trauma	Trauma team on duty; operating theatre free; blood units available for major trauma
Obstetric	Obstetrician on duty; obstetric theatre free; blood available where haemorrhage risk is high
A hospital must also be accepting. Hospitals failing the gate are excluded, and the reason is recorded.
10.3 Ranking
Score = travel ETA in minutes + expected wait in minutes. Lower is better. Ties are broken by shorter distance, then by higher data confidence.
Auto-selection uses only eligible hospitals with Live or Reported data for every gate item. Estimated items require dispatcher confirmation.
10.4 Output
One recommendation, two backups in order, and a reason in one sentence. Example: ‘Hospital B: ICU bed and cardiology on duty. 14 minutes total, 4 minutes more than the nearest eligible option.’
10.5 Re-evaluation triggers
Trigger	Action	Who is told
A required resource drops to zero	Re-run matching	Dispatcher and crew
Hospital sets intake to Not accepting	Re-run matching	Dispatcher and crew
ETA changes by more than 3 minutes	Update ETA; re-rank only if the order changes	Crew
Patient status changes	Re-run with new severity	Dispatcher and crew
Crew overrides	Log override; recalculate backups	Dispatcher
Dispatcher requests	Re-run matching	Crew
No pre-alert acknowledgement after 2 minutes	No change to route	Dispatcher
10.6 Critical override
When status is Unstable or Arrest, the system shows the nearest hospital that can stabilise the patient, labelled as a critical override. After stabilisation, the system re-evaluates for definitive care. The crew makes the final call.
10.7 Pre-alert fields
Allowed: anonymous case ID, emergency type, condition category, severity level, ETA, required resources, ambulance ID.
Not allowed: patient name, address, phone number, identity document numbers, or date of birth.
10.8 Freeze rule
After crew acceptance, the recommendation does not change for 60 seconds unless a safety trigger applies. This prevents the crew from receiving conflicting instructions.
11. Data model
Entity	Key fields	Notes
Hospital	ID, name, address, location, zone, accepting flag	From OSM and BMC open data; verified quarterly
Capability	Hospital ID, emergency type, verified by, verified at	Signed off by the hospital’s clinical lead
Readiness record	Hospital ID, resource, value, tier, source, updated at	One record per resource per hospital
Incident	ID, emergency type, severity, location, patient count, status, merged into	No patient name or identifiers
Ambulance	ID, operator, status, last location, last seen	Location is shared only with the dispatcher
Recommendation	Incident ID, ordered hospitals, scores, reason, superseded by	Every version is kept
Decision	Incident, actor, action, reason code, note, time	Accept, override or choose
Pre-alert	Incident, hospital, state, ETA, sent at, acknowledged at, reason	States as in FR-31
Outcome	Incident, final hospital, category, time	Arrived, diverted or cancelled
User	ID, role, hospital ID (for hospital roles), status	Roles set by admin
Audit event	ID, time, actor ID, event type, entity IDs, non-personal payload	Append-only
Data feed	Hospital ID, source type, last seen, health	Used by P13
12. Non-functional requirements
Performance
• Recommendation within 2 seconds of data submission (target, 95th percentile).
• Dispatcher board updates within 5 seconds of a change (target).
• Pages load within 3 seconds on 4G (target).
Availability and resilience
• 99.5% monthly availability during pilot hours (target).
• Crew app works offline for at least 60 minutes with cached data (target).
• Queued offline actions are never lost; each is sent once and confirmed.
• If the dispatch network fails, dispatch falls back to phone or radio using the cached hospital list.
Security
• Encryption in transit (TLS 1.2 or later) and at rest (AES-256).
• Role-based access on every API route, tested for hospital data isolation.
• Rate limiting and input validation on all forms.
• Application logs contain no personal data.
• Security review and penetration test before any live use.
Privacy and data residency
• Data stored in India.
• Purpose limitation: data is used only for routing, pre-alert and audit.
• Retention periods are proposed and must be confirmed by legal review (see section 15).
Accessibility
• WCAG 2.2 AA.
• Text contrast at least 4.5:1; control outlines at least 3:1.
• Touch targets at least 48 px on crew screens, 40 px on desktop.
• Status is always shown as text, never by colour alone.
• Respects the reduced-motion setting.
Compatibility
• Desktop: current Chrome, Edge and Safari.
• Mobile: Android 10 or later; iOS 15 or later.
• Crew layouts from 360 px to 430 px wide; dispatcher layouts from 1280 px.
Observability
• Alerts for feed failures, stale data above threshold, and recommendation latency above target.
13. Design system
The interface should look calm, plain and trustworthy. It should be readable in direct sunlight and at night, and it should never make the user wait for decoration.
13.1 Principles
1.  State is written in words. Every status has a text label.
2.  One primary action per screen.
3.  Plain language. ‘Hospital’, not ‘facility’.
4.  Show data age wherever data is shown.
5.  Speed beats decoration.
What we avoid: gradients, glass effects, glowing borders, neon accents, emoji as icons, sparkle or ‘AI’ decoration, heavy drop shadows, auto-playing animation, and text that appears only as an icon.
13.2 Colour tokens
Token	Hex	Use	Contrast on white
Ink	#1F2933	Primary text	14.7:1
Accent	#1D4E89	Primary buttons, links, focus ring	8.4:1
Live	#1E6B3A	LIVE label	6.5:1
Reported	#8A5300	REPORTED label	6.3:1
Estimated	#5B6470	ESTIMATED label	6.0:1
Critical	#B42318	Override, critical banner, errors	6.6:1
Control border	#6B7280	Input and button outlines	4.8:1
Surface	#F5F7FA	Page background	Used behind text of 14:1 or higher
Card	#FFFFFF	Cards and panels	Base
All text colours meet 4.5:1 against the surface they sit on. Decorative dividers may use a lighter grey that is not needed for meaning.
13.3 Status labels
Label	Meaning	Visual treatment
LIVE	Tier 1 data, updated within 5 minutes	Solid pill, Live colour
REPORTED	Tier 2 data, updated within 45 minutes	Outlined pill, Reported colour
ESTIMATED	Tier 3 data, predicted from history	Dashed outline, Estimated colour
SELECTED	Chosen hospital	Solid accent pill with tick text
EXCLUDED	Failed the gate	Outlined pill with cross text, critical colour
NEEDS UPDATE	Data older than 30 minutes	Text-only label with clock text
Each label is text first. The shape is a second cue for colour-blind users.
13.4 Typography
Font stack: system-ui, Roboto, Segoe UI, Arial. Regular and semibold weights only.
Style	Size / line height	Use
Display	32 / 40 px	ETA on crew screen
Heading 1	28 / 36 px	Page titles
Heading 2	22 / 30 px	Section titles
Heading 3	18 / 26 px	Card titles
Body	16 / 24 px	Default text
Small	14 / 20 px	Labels, helper text, captions
No text is smaller than 14 px.
13.5 Layout and spacing
• 8-point spacing grid.
• Crew: single column, 16 px side margins, sticky bottom action bar.
• Dispatcher: three columns (queue 320 px, map flexible, summary 360 px).
• Hospital and admin: content width up to 1200 px.
• Cards: 1 px border, 8 px corner radius, no shadow.
13.6 Components
• Buttons: primary (filled accent), secondary (outlined), destructive (critical colour). Height 48 px on crew screens, 40 px on desktop. Disabled buttons explain why they are disabled.
• Inputs: label always visible above the field; helper text below; error text with an icon and plain words.
• Intake switch: labelled Accepting or Not accepting, never an unlabelled toggle.
• Stepper: minus and plus buttons around a number, 48 px targets.
• Tables: sticky header, 44 px rows, sortable columns with text indicators.
• Banners: info (accent), warning (Reported colour), critical (critical colour). Critical banners stay until acknowledged.
• Toasts: for non-critical confirmations only, shown for 4 seconds.
• Empty states: a sentence explaining why, plus one action.
• Loading: plain placeholder blocks, never spinners alone.
13.7 Icons
One outline icon set at 24 px. On crew screens, every icon sits beside a text label.
13.8 Content style
• Short sentences. Active voice.
• Times in 24-hour format. Dates as 19 Dec 2026.
• Distances in kilometres and metres. ETAs in minutes.
• Numbers as digits.
13.9 Key screen layouts
P03 Dispatcher board: top bar with connection status, last update and tier counts. Left column: incident queue with severity and time. Centre: map with ambulance and hospital pins, each pin labelled with its tier. Right column: selected incident summary with the recommendation above the fold.
P05 Crew view: incident ID and status at top; destination name, distance and a large ETA; one-line reason and data tier; patient status control; sticky bar with Accept and Override.
P07 Hospital readiness: intake switch at the top; freshness line; one card per resource with a stepper or yes-no choice; a single ‘Still correct’ button at the bottom.
13.10 Dark mode
Not in MVP. Planned for the pilot for night shifts, using the same tokens with a dark surface and light text.
14. Success metrics
Metric	Definition	Target (to validate in pilot)
Time to recommendation	95th percentile from data submit to display	2 seconds or less
Recommendation acceptance	Share of recommendations accepted without override	Measured; baseline set in pilot
Override reasons	Distribution across reason codes	Reviewed monthly by clinical lead
Redirections	Transfers after arrival, per 100 incidents	Lower than pre-pilot baseline
Pre-alert acknowledgement	Median time from send to acknowledgement	1 minute or less
Readiness freshness	Share of pilot hospitals with Live or Reported data	80% or more
Feed availability	Share of time each feed is healthy	99% or more
Offline completeness	Share of offline actions synced without loss	100%
15. Dependencies, risks and open decisions
Dependencies: hospital MoUs; BMC hospital list; OSRM hosting; traffic data licence; SMS gateway; clinical sign-off; legal review; 108 integration agreement.
Risk	Impact	Mitigation
Few hospitals share live data	Most data is Tier 2 or 3; value is reduced	Start with 3 to 5 hospitals; make updates take under 10 seconds
Clinical rules are wrong	Patient harm	Clinical sign-off; replay testing; shadow mode before live use
Traffic data is expensive or restricted	ETA accuracy falls	Choose a licence early; use history model as fallback
Staff do not keep data current	Stale tiers	Staleness rules; reminders at shift change; freshness labels
Liability disputes	Legal exposure	Decision-support terms; audit log; legal review
Privacy breach	Regulatory and trust damage	Minimal data; India hosting; access control; penetration test
Crews reject the tool	Adoption fails	Crew input in design; override reasons used for improvement
Open decision	Options	Owner	Needed by
Traffic data source	Paid API, history model, or both	Product	Before pilot
Crew authentication	One-time code or device-bound login	Product and security	Before pilot
Retention periods	Proposed: identifiable data 90 days; anonymised audit 5 years	Legal	Before pilot
Clinical rules and capability flags	Approve or amend section 10	Clinical lead	Before live use
MVP language scope	English only, or English and Hindi	Product	MVP day 1
Hosting region	Confirm India region for all services	Engineering	Before pilot
16. MVP acceptance and demo script
Acceptance checklist
• Pages P01 to P08 and P14 (basic) are built and reachable by role.
• The eligibility gate and ranking run on the simulated feed, with the three-hospital example giving Hospital B.
• Excluded hospitals are listed with reasons.
• Crew can accept, override with a reason, and set patient status.
• Hospital can update readiness, switch intake, and acknowledge a pre-alert.
• Every decision appears in the audit log.
• No patient identifiers appear on any dispatcher or pre-alert screen.
• Data tier labels appear everywhere a hospital is shown.
Demo script (about 5 minutes)
1.  Sign in as dispatcher. Create a cardiac incident, status unstable. Expected: recommendation Hospital B, two backups, Hospital A and C excluded with reasons.
2.  Confirm the recommendation. Expected: crew view updates.
3.  Sign in as crew (second window). Accept. Expected: pre-alert appears on the hospital screen.
4.  Sign in as hospital. Acknowledge, then mark Preparing and Ready. Expected: dispatcher sees each state change.
5.  Switch Hospital B to Not accepting. Expected: re-evaluation; crew banner shows the new recommendation.
6.  Crew overrides with a reason. Expected: override logged; dispatcher notified.
7.  Turn off network on the crew device. Expected: offline banner; route still shown; override queued.
8.  Restore network. Expected: queued override sent. Close the incident and open the audit log. Expected: full sequence visible.
17. Glossary
• Audit log: a record of every decision and change, which cannot be edited.
• Critical override: a changed recommendation for an unstable or arrested patient, to the nearest stabilising hospital.
• Data tier: how current a hospital’s readiness data is: Live, Reported or Estimated.
• DPDP Act: the Digital Personal Data Protection Act, 2023 (India).
• Eligibility gate: the set of conditions a hospital must meet before it can be ranked.
• MoU: memorandum of understanding, a written agreement to pilot with a hospital.
• OSRM: an open routing engine that calculates routes on road networks.
• Pre-alert: an advance notice sent to the receiving hospital with minimum data.
• PWA: progressive web app, a website that can work offline on a phone.
• Shadow mode: the system runs alongside real dispatch without affecting decisions, so its output can be checked.