/** Public feature pages under /features, written for search: one feature per page. */
import type { Brand } from "@/components/brand-logo";

export type FeaturePlan = "Free" | "Pro" | "Team";

export type Feature = {
  slug: string;
  /** Short name for cards, nav and the pricing table. */
  name: string;
  /** Page title and h1, with the words people search for. */
  title: string;
  /** Shorter title for search results, when `title` is over 60 characters. */
  seoTitle?: string;
  description: string;
  plan: FeaturePlan;
  /** Extra plan note, such as a Team-only part. */
  planNote?: string;
  intro: string;
  benefits: [title: string, text: string][];
  steps: string[];
  faq: [question: string, answer: string][];
  /** Blog post with the full walkthrough. */
  post?: string;
  /** Cover image, the blog post's if it has one. */
  image: string;
  /** Logos of the services it connects to. */
  brands?: Brand[];
  /** Shows how to install the app on the phone that opens the page. */
  install?: true;
  /** Shown only once AI is switched on: see liveFeatures in src/server/site-content.ts. */
  needs?: "ai";
};

/** In the order they're shown. The homepage shows the first nine as cards and links to the rest. */
export const features: Feature[] = [
  {
    slug: "phone-app",
    name: "Phone app",
    title: "Booking app for iPhone and Android, free on every plan",
    seoTitle: "Free booking app for iPhone and Android",
    description: "Put your bookings on your phone's home screen and get a notification when a client books, moves or cancels. For iPhone, iPad and Android, free on every plan.",
    plan: "Free",
    intro: "Between clients, your phone is your front desk. Put CalBuz on your home screen, check your day with one tap and hear about each booking the moment it’s made.",
    benefits: [
      ["Your day, one tap away", "CalBuz opens from its own icon, full screen, on today’s bookings. Press and hold the icon on Android to jump to the calendar or your bookings."],
      ["Know when someone books", "Get a notification for new bookings and requests, changes, cancellations and payments. Tap it to open that booking."],
      ["All your brands on one phone", "Run several brands on Team? Each notification names its brand, and a tap opens the right one."],
      ["In charge of your devices", "See which phones and computers get your notifications. If you lose one, log it out from another."],
    ],
    install: true,
    steps: [
      "Open this page on your phone, in Safari on an iPhone or iPad and in Chrome on Android.",
      "Follow the steps above to add CalBuz to your home screen.",
      "Open it from its new icon and log in, or sign up free.",
      "Go to Settings → Phone app, tap Turn on notifications, then Send a test.",
    ],
    faq: [
      ["Is CalBuz in the App Store or Google Play?", "No. It installs from your browser in a few taps, and always opens the latest version, so there are no updates to download."],
      ["Which phones does it work on?", "iPhones and iPads get notifications from iOS or iPadOS 16.4 on, and so do Android phones with Chrome. You can also install it on a computer with Chrome or Edge."],
      ["Does it cost extra?", "No. The app and its notifications are included in every plan, Free too."],
      ["Do my clients need the app?", "No. They book from your link in any browser, without an app or an account."],
      ["Can my staff use it?", "The app is for the owner’s login. On Team, staff can see their own schedule in the browser with a private code from you."],
      ["What if I lose my phone?", "Open Settings → Phone app on another device and log the phone out. It stops getting notifications and can’t open your dashboard. The app keeps no bookings or client details on the phone."],
    ],
    image: "/blog/phone-app.png",
  },
  {
    slug: "white-label",
    name: "White label",
    title: "White label booking software: your brand, none of ours",
    description: "Booking pages, emails, link previews and calendar files with your name and logo, and no CalBuz branding. Add your own booking domain. On CalBuz Pro.",
    plan: "Pro",
    planNote: "Sending from your own email address is on Team",
    intro: "Clients should remember your business, not your booking tool. On Pro, our name comes off what they see: your pages, the preview of your link, their emails and their calendar.",
    benefits: [
      ["Pages with only your brand", "No CalBuz badge. Your logo, colours and fonts are on the page, and your name and icon are in the browser tab and on the home screen."],
      ["Link previews that sell you", "Share your link on WhatsApp, on Facebook or in a message, and the preview shows your name, logo and colour."],
      ["Your own booking address", "Clients book at an address like book.yourbusiness.com. Links in their emails and calendar use it too."],
      ["Emails and calendar files", "Confirmations, reminders and the event clients add to their calendar carry your name, with no mention of CalBuz."],
    ],
    steps: [
      "On Pro, the badge is gone straight away. Add your logo under Settings → Business and your colours under Settings → Booking page.",
      "Open Settings → White label to check what clients see, including the preview of your link.",
      "For your own address, enter it under Your own booking domain and add the two DNS records shown.",
      "We connect the domain and email you when it’s live. Your CalBuz link keeps working.",
    ],
    faq: [
      ["Is white label part of the free month?", "Yes. The one difference is a small line at the end of emails, which says they were sent by CalBuz. It goes when you subscribe to Pro or Team."],
      ["Which address do emails come from?", "On Pro they show your business’s name and are sent from a shared calbuz.com address. On Team you can send them from your own, like hello@yourbusiness.com."],
      ["What if I don’t add a domain?", "Your pages carry only your brand, and their address starts with calbuz.com."],
      ["Can each of my brands have its own domain?", "Yes. On Team, every brand has its own name, logo, colours and booking domain."],
      ["What happens if I go back to Free?", "A small CalBuz badge returns to your booking page. Your own domain sends clients to your CalBuz page, so links you’ve shared still work."],
    ],
    image: "/blog/white-label.png",
  },
  {
    slug: "ai-assistant",
    name: "AI assistant",
    title: "AI booking assistant that answers clients and finds a time",
    seoTitle: "AI booking assistant for your booking page",
    description: "An AI assistant on your booking page answers clients' questions and shows times they can book. AI also drafts your service descriptions. On CalBuz Pro.",
    plan: "Pro",
    planNote: "150 replies a month on Pro, 400 on Team",
    intro: "“Is parking free? And do you have anything on Friday after work?” The assistant answers from what you’ve published, then shows open times to tap, even while you’re with another client.",
    benefits: [
      ["Answers from your own details", "It uses your services, prices, opening hours, booking policy and the notes you add. When it doesn’t know, it sends the client to you."],
      ["Shows times that are open", "A client asks for “Friday after work” and gets times to tap. Each one opens your normal booking form."],
      ["Never books by itself", "It can’t make, change or cancel a booking, and it doesn’t see your clients or your calendars."],
      ["Writes your first draft", "Write with AI drafts a service description and up to three booking questions. You pick what to keep."],
    ],
    steps: [
      "Open Settings → AI assistant in your CalBuz dashboard.",
      "Add anything clients ask about often, such as parking or what to bring.",
      "Tick Show the assistant on my booking page and save.",
      "Try it on your page: ask a question, then ask for a time.",
    ],
    faq: [
      ["Which plans include it?", "Pro and Team. Pro has 150 replies and 40 drafts a month, Team 400 and 100, shared by all your brands. The free month has 30 and 10."],
      ["What happens when the replies run out?", "The assistant is hidden until the next month, and clients book as usual. We send you a notification."],
      ["Can the AI get things wrong?", "Yes, any AI can. The booking form always shows your real prices and times, and clients confirm there."],
      ["Which languages does it speak?", "It answers in the language the client writes in."],
      ["Where does the chat go?", "To Anthropic, which runs the AI. CalBuz doesn’t keep the chats and sends nothing from your calendars. Our privacy policy has the details."],
    ],
    image: "/blog/ai-assistant.png",
    needs: "ai",
  },
  {
    slug: "booking-form-questions",
    name: "Booking form questions",
    title: "Custom booking form fields: ask before the appointment",
    description: "Add your own fields to the booking form: short answers, choices, tick boxes, numbers, dates, phone numbers and links. Free on every CalBuz plan.",
    plan: "Free",
    intro: "Know about the allergy, the car model or the exam date before the appointment starts. Add your own questions to any service, and the answers arrive with the booking.",
    benefits: [
      ["Nine kinds of question", "Short answer, paragraph, choose one, choose several, tick box, number, date, phone number and web link."],
      ["Different for each service", "Ask up to 10 questions per service, and choose which ones a client has to answer."],
      ["Answers you can use", "CalBuz checks that a date is a date and a phone number is complete before the booking goes through."],
      ["Where you need them", "Answers show on the booking, in your new-booking email and in the spreadsheet you can export."],
    ],
    steps: [
      "Open Scheduling in your CalBuz dashboard and choose a service.",
      "Under Booking questions, choose Add a question and pick its type.",
      "Write the question, add the choices if it has any, and tick Required if you need an answer.",
      "Save, then open your booking page to see the form as a client.",
    ],
    faq: [
      ["Do custom fields cost extra?", "No. All nine kinds are on every plan, Free too."],
      ["Can clients agree to my terms when they book?", "Yes. Add a tick box with your own wording, such as “I agree to the cancellation policy”, and make it one that must be ticked to book."],
      ["Which details are always asked?", "Name, and a phone number, an email address or both, depending on how you contact clients."],
      ["How is this different from a routing form?", "Booking questions belong to a service the client has already chosen. A routing form asks first, then sends each person to the right service or teammate."],
    ],
    image: "/blog/booking-form-questions.png",
  },
  {
    slug: "multiple-brands",
    name: "Several brands, one login",
    title: "Run several brands from one scheduling account",
    description: "Manage up to 5 separate brands from one CalBuz login, each with its own booking page, services, hours, colours and clients. Switch between them in one click on the Team plan.",
    plan: "Team",
    intro: "Run a salon and a training academy? A clinic and a wellness brand? Each brand gets its own booking page, services, hours and clients, and you switch between them from your account menu without logging out.",
    benefits: [
      ["Up to 5 brands", "Each brand has its own booking link, name, logo, colours, services, hours, staff and clients. Clients only ever see the brand they book."],
      ["One login, one click to switch", "Pick a brand from your account menu and the whole dashboard switches to it: bookings, calendar, team, reminders and settings."],
      ["One Team plan covers them all", "Every brand shares your main workspace's Team plan. There's no extra charge per brand."],
      ["Starts from your settings", "A new brand copies your time zone, currency and booking rules, so you only change what's different."],
    ],
    steps: [
      "Open Settings → Brands in your CalBuz dashboard.",
      "Enter the brand's name and its booking link, then add it.",
      "Add the brand's services; you're switched to it straight away.",
      "Switch brands any time from your account menu in the top right.",
    ],
    faq: [
      ["How many brands can I have?", "Up to 5 brands on one Team plan, including your main workspace."],
      ["Do brands share clients or bookings?", "No. Each brand keeps its own clients, bookings, services and settings, so nothing mixes between them."],
      ["Do I pay for each brand?", "No. All your brands use your main workspace's Team plan."],
    ],
    post: "run-multiple-brands-one-booking-account",
    image: "/blog/run-multiple-brands-one-booking-account.png",
  },
  {
    slug: "send-from-your-own-email",
    name: "Your own email sender",
    title: "Send booking emails from your own email address",
    description: "Send booking confirmations and reminders from your own domain, like hello@yourstudio.com, instead of a scheduling tool's address. Verified with DNS for better delivery, on the CalBuz Team plan.",
    plan: "Team",
    intro: "Clients trust emails that come from you. Send confirmations, reminders and changes from your own address at your own domain, and replies land straight in your inbox.",
    benefits: [
      ["Your name, your address", "Clients see your business name and an address like hello@yourstudio.com, not a scheduling tool's."],
      ["Replies come to you", "When a client hits reply to a confirmation or reminder, the message goes to your own mailbox."],
      ["Verified for delivery", "You add a few DNS records to your domain so inboxes know the mail is really from you. CalBuz checks them and shows which ones are found."],
      ["Safe fallback", "Until your domain is verified, emails keep going out from CalBuz, so no client misses a confirmation."],
    ],
    steps: [
      "Open Settings → Email sender in your CalBuz dashboard.",
      "Enter the name clients should see and an address at your own domain.",
      "Add the DNS records shown at the company that manages your domain.",
      "Click Check DNS records. Once they're found, client emails come from you.",
    ],
    faq: [
      ["Can I use a Gmail or Outlook address?", "No. Shared mailbox domains like gmail.com can't be verified for sending, so use an address at a domain you own."],
      ["How long does verification take?", "DNS changes usually show within minutes, but some providers take a few hours. You can check again at any time."],
      ["Which emails use my address?", "Emails to your clients about their bookings: confirmations, reminders, changes and cancellations."],
    ],
    post: "send-booking-emails-from-your-own-domain",
    image: "/blog/send-booking-emails-from-your-own-domain.png",
  },
  {
    slug: "membership-booking",
    seoTitle: "Membership booking with member perks",
    name: "Members and member perks",
    title: "Membership booking with member links, discounts and free sessions",
    description: "Give members their own booking link with members-only services, a member discount or free sessions every quarter. Keep members in sync with your membership system through the CalBuz Members API.",
    plan: "Pro",
    planNote: "Syncing members from your own system with the Members API is on Team.",
    intro: "Memberships work best when the perks are easy to use. Each member gets a personal booking link. When they book through it, CalBuz applies their perks on its own: a members-only service, a free session each quarter, or a member price.",
    benefits: [
      ["A personal link for each member", "Members book from their own link with their email already filled in. Nobody needs a password or a discount code."],
      ["Free sessions every quarter", "Give members a set number of free bookings per service each quarter, like one free consultation. CalBuz counts them and switches to the member price when they're used."],
      ["Member discounts and members-only services", "Take a percentage off for members, or hide a service from your public page so only members can see and book it."],
      ["Sync with your membership system", "On Team, the Members API adds, updates and turns off members from your own website or app. When a membership ends, their perks stop at once."],
    ],
    steps: [
      "Open Members in your CalBuz dashboard and add a member's name and email.",
      "Edit a service and open Member perks to set free bookings per quarter, a discount or members-only.",
      "Copy the member's link and send it to them, or show it in your members' area.",
      "On Team, use the Members API to keep the list in step with your membership system.",
    ],
    faq: [
      ["How does CalBuz know someone is a member?", "Members book through their personal link. Their email is fixed on the booking form, so the perks only go to them."],
      ["What happens when a membership ends?", "Turn the member off, in CalBuz or through the API, and their link stops working straight away. Past bookings stay."],
      ["Can free sessions and a discount work together?", "Yes. Free bookings are used first each quarter, then the member discount applies."],
    ],
    post: "membership-booking-perks",
    image: "/blog/membership-booking-perks.png",
  },
  {
    slug: "whatsapp-reminders",
    brands: ["whatsapp"],
    name: "WhatsApp reminders",
    title: "WhatsApp appointment reminders that cut no-shows",
    description: "Remind clients of their appointments on WhatsApp in their own language. Send each reminder in one tap for free, or let CalBuz send them automatically the day before on Pro.",
    plan: "Free",
    planNote: "Automatic reminders, sent for you with reminder credits, are on Pro. Clinic queue alerts are on Team.",
    intro: "Your clients already answer you on WhatsApp. CalBuz writes a reminder for every booking in your client’s language, ready to send in one tap from your own number, with no message fees. On Pro, reminders go out on their own the day before each visit.",
    benefits: [
      ["One tap, no fees", "The Reminders page lists tomorrow’s bookings with a message ready for each client. Tap Send and press send in WhatsApp."],
      ["In your client’s language", "Ready-made messages in English, Spanish, French, Arabic, Urdu and Roman Urdu. On Pro, rewrite them in your own words."],
      ["Automatic on Pro", "Clients opt in when they book and get a reminder the day before. Each sent reminder uses one reminder credit."],
      ["Respects every client", "Only clients who opt in get automatic messages, and anyone can reply STOP to stop them. Email reminders cover everyone else."],
    ],
    steps: [
      "Add your WhatsApp number in Settings so clients can reach you.",
      "Open Reminders in your CalBuz dashboard to see tomorrow’s bookings.",
      "Tap Send next to each client and press send in WhatsApp.",
      "On Pro, turn on automatic reminders in Settings → Tracking & tools.",
    ],
    faq: [
      ["Are WhatsApp reminders free?", "Yes. One-tap reminders sent from your own WhatsApp are free on every plan, with no message fees. Automatic reminders on Pro use reminder credits."],
      ["Do I need the WhatsApp Business app?", "No. One-tap reminders open whichever WhatsApp you use on your phone or computer."],
      ["When do automatic reminders go out?", "The day before the visit, only to clients who ticked the reminder box when they booked."],
      ["Can clients stop the messages?", "Yes. Replying STOP stops automatic messages, and START turns them back on."],
    ],
    post: "whatsapp-appointment-reminders",
    image: "/blog/whatsapp-appointment-reminders.png",
  },
  {
    slug: "routing-forms",
    name: "Routing forms",
    title: "Routing forms for appointment booking",
    description: "Ask a few questions before someone books, then send them to the right service, teammate, website or message. Qualify leads and cut wrong bookings with CalBuz routing forms.",
    plan: "Pro",
    planNote: "Routing to a specific teammate is on Team.",
    intro: "Most wrong bookings happen because a new client has to guess which service fits. A routing form asks first, then opens the right booking page with their name and email already filled in.",
    benefits: [
      ["Fewer wrong bookings", "Multiple choice and short answer questions decide where each visitor goes, so a sore knee reaches the sports physio rather than a general slot."],
      ["Route to a service, a person, a website or a message", "Open a service’s booking page, preselect a teammate on Team, send people to another page, or show a message instead of a calendar."],
      ["First match wins, with a safe fallback", "Routes run from the top. An “Otherwise” route catches everyone else, so nobody hits a dead end."],
      ["See every response", "Each answer is saved with where the person was sent, so you learn what new clients ask for most."],
    ],
    steps: [
      "Open Routing forms in your CalBuz dashboard and give the form a title.",
      "Edit the starter questions: name, email and a multiple choice question that lists your services.",
      "Point each route at a service, teammate, website or message, and set the Otherwise route.",
      "Share the form link or put it behind the “Book now” button on your website.",
    ],
    faq: [
      ["What is a routing form?", "A short questionnaire shown before your booking calendar. The answers decide which service, person, website or message the visitor sees next."],
      ["Which plan includes routing forms?", "Routing forms are included in CalBuz Pro and Team. Sending visitors to a specific teammate needs Team."],
      ["Do clients have to type their details twice?", "No. Name and email answers are carried into the booking form."],
      ["Can a route match part of an answer?", "Yes. Use “contains” to match words inside a short answer, ignoring capital letters and accents."],
    ],
    post: "routing-forms-appointment-booking",
    image: "/blog/routing-forms-appointment-booking.png",
  },
  {
    slug: "booking-page-templates",
    name: "Booking page templates",
    title: "Booking page templates and a custom booking page design",
    description: "Pick from seven booking page templates and customise colour, font, corners, layout and cover with a live preview. A branded booking page for salons, clinics, consultants and studios.",
    plan: "Pro",
    planNote: "Classic is free. Studio, with a team section, is on Team.",
    intro: "Clients who find you on Instagram or your website expect your booking page to look like you. Choose a template, then make it yours with your colour, font and layout, and preview every change before you publish.",
    benefits: [
      ["Seven templates", "Classic is free. Minimal, Bold, Soft, Editorial and Midnight are on Pro, and Studio, a wide page that introduces your team, is on Team."],
      ["Your exact brand colour", "Pick a preset or enter a hex code. CalBuz checks that button text stays readable."],
      ["Fonts, corners, layout and cover", "Choose DM Sans, Space Grotesk, Nunito or Fraunces, soft, sharp or round corners, a list or tiles, and a gradient, colour band or pattern cover."],
      ["Consistent from start to finish", "The service page, time picker and confirmation all use the same design, on phones and desktops, in light and dark mode."],
    ],
    steps: [
      "Go to Settings → Booking page in your CalBuz dashboard.",
      "Choose a template; the live preview updates straight away.",
      "Set your accent colour, font, corners, services layout, cover and welcome line.",
      "Save, then open your live page to check it on your phone.",
    ],
    faq: [
      ["Are booking page templates free?", "Classic is free on every plan. The premium templates and all customisation options are included in Pro and Team. Studio is on Team."],
      ["Can I use my own brand colour?", "Yes. Enter any hex code. CalBuz asks for a darker shade if white button text would be hard to read."],
      ["What happens if I downgrade?", "Your page goes back to Classic, and your saved design is kept for when you upgrade again."],
    ],
    post: "booking-page-templates",
    image: "/blog/booking-page-templates.png",
  },
  {
    slug: "slack-teams-google-chat",
    seoTitle: "Booking notifications in Slack, Teams and Google Chat",
    brands: ["slack", "microsoft-teams", "google-chat"],
    name: "Slack, Teams and Google Chat",
    title: "Booking notifications in Slack, Microsoft Teams and Google Chat",
    description: "Post new, moved and cancelled bookings to a Slack, Microsoft Teams or Google Chat channel with an incoming webhook. Keep your whole team up to date without checking a calendar.",
    plan: "Pro",
    intro: "When a booking changes, the right people should hear about it where they already talk. CalBuz posts a short message to your team channel every time a client books, reschedules or cancels.",
    benefits: [
      ["Every change, in one channel", "New bookings, booking requests, moves and cancellations each get a clear message with the service, client, time, staff member and booking code."],
      ["Works with the chat you use", "Slack incoming webhooks, Microsoft Teams workflows and Google Chat webhooks are all supported."],
      ["Checked when you connect", "CalBuz sends a test message as you connect, so you know the channel is right."],
    ],
    steps: [
      "Create an incoming webhook in Slack, a “Post to a channel when a webhook request is received” workflow in Teams, or a webhook in Google Chat.",
      "In CalBuz, open Integrations → Team chat and paste the URL.",
      "Make a test booking and watch it appear in the channel.",
    ],
    faq: [
      ["Which plan includes Slack notifications?", "Team chat notifications for Slack, Microsoft Teams and Google Chat are included in CalBuz Pro and Team."],
      ["Do I need a paid Slack plan?", "No. Incoming webhooks work on free Slack workspaces."],
    ],
    post: "slack-hubspot-mailchimp-booking-integrations",
    image: "/blog/slack-hubspot-mailchimp-booking-integrations.png",
  },
  {
    slug: "hubspot-integration",
    seoTitle: "HubSpot scheduling integration for bookings",
    brands: ["hubspot"],
    name: "HubSpot",
    title: "HubSpot scheduling integration: contacts and meetings from every booking",
    description: "Create or update HubSpot contacts and log meetings automatically when clients book, reschedule or cancel. Works with free HubSpot using a private app token.",
    plan: "Pro",
    intro: "Every booking is a sales or client conversation worth recording. CalBuz keeps HubSpot current: the contact by email, and a meeting that moves or closes when the booking does.",
    benefits: [
      ["Contacts by email", "New clients are created in HubSpot and returning clients are updated, without duplicates."],
      ["Meetings that follow the booking", "A meeting is logged as scheduled, then marked rescheduled or cancelled on the same record."],
      ["Your own private app", "Connect with a HubSpot private app token. Data goes straight from CalBuz to your HubSpot account."],
    ],
    steps: [
      "In HubSpot, open Settings → Integrations → Private apps and create an app with the contacts read and write scopes.",
      "Copy the token and paste it into CalBuz under Integrations → CRM and email marketing.",
      "Make a test booking and check the contact’s timeline in HubSpot.",
    ],
    faq: [
      ["Does the HubSpot integration work with free HubSpot?", "Yes. Private apps are available on free HubSpot accounts."],
      ["Which plan includes HubSpot?", "The HubSpot integration is included in CalBuz Pro and Team."],
    ],
    post: "slack-hubspot-mailchimp-booking-integrations",
    image: "/blog/slack-hubspot-mailchimp-booking-integrations.png",
  },
  {
    slug: "mailchimp-integration",
    seoTitle: "Mailchimp integration for booking pages",
    brands: ["mailchimp"],
    name: "Mailchimp",
    title: "Mailchimp integration: add clients to your audience when they book",
    description: "Add every client who books to a Mailchimp audience, tagged by service, for follow-ups and seasonal offers. Works with free Mailchimp.",
    plan: "Pro",
    intro: "Your booking page meets new clients every week. CalBuz adds each one to your Mailchimp audience with a tag for the service they booked, so your next follow-up reaches the right people.",
    benefits: [
      ["Tagged by service", "Each contact is tagged “CalBuz” and with the service name, ready for segments such as everyone who booked a class."],
      ["Consent-aware", "New people are added as transactional contacts, not marketing subscribers, until they agree to marketing."],
      ["Quiet on cancellations", "Cancelling a booking doesn’t touch the contact."],
    ],
    steps: [
      "In Mailchimp, create an API key under Profile → Extras → API keys and copy your audience ID from Audience → Settings.",
      "Paste both into CalBuz under Integrations → CRM and email marketing.",
      "Make a test booking and find the contact in your audience.",
    ],
    faq: [
      ["Does it work with free Mailchimp?", "Yes. API keys and audiences are available on Mailchimp’s free plan."],
      ["Which plan includes Mailchimp?", "The Mailchimp integration is included in CalBuz Pro and Team."],
    ],
    post: "slack-hubspot-mailchimp-booking-integrations",
    image: "/blog/slack-hubspot-mailchimp-booking-integrations.png",
  },
  {
    slug: "meta-pixel",
    seoTitle: "Meta Pixel tracking for booking pages",
    brands: ["meta"],
    name: "Meta Pixel",
    title: "Meta Pixel for booking pages: track Facebook and Instagram ad bookings",
    description: "Add your Meta Pixel to your booking page and measure Facebook and Instagram ads by real bookings with Schedule and Lead events. CalBuz sends no client details.",
    plan: "Pro",
    intro: "Clicks don’t pay the rent; bookings do. With your Meta Pixel on your CalBuz booking page, Meta can count the appointments your ads bring in and optimise for more of them.",
    benefits: [
      ["Schedule and Lead events", "Each booking sends both standard events with the price, currency and service name, so you can pick either as a conversion."],
      ["No personal data", "CalBuz sends Meta no names, emails, phone numbers or notes. The Pixel doesn’t run on private pages, such as a client’s booking or a member’s link."],
      ["Counted once", "A booking is only counted once, even if the client reloads the confirmation page."],
    ],
    steps: [
      "Copy your Pixel ID from Meta Events Manager.",
      "In CalBuz, go to Settings → Tracking & tools and paste it into Meta Pixel ID.",
      "Make a test booking and check Test events in Events Manager.",
      "Choose Schedule as the conversion event for your campaigns.",
    ],
    faq: [
      ["Which events does CalBuz send?", "PageView on your public booking pages, and Schedule and Lead when someone books there."],
      ["Can Meta still collect my clients’ details?", "CalBuz turns off the Pixel’s own collection of button clicks and page details. If you turn on automatic advanced matching in Meta Events Manager, Meta’s script looks for details such as an email address on your booking form, so leave it off if you don’t want that."],
      ["Which plan includes the Meta Pixel?", "The Meta Pixel and the Google tag are included in CalBuz Pro and Team."],
    ],
    post: "meta-pixel-booking-tracking",
    image: "/blog/meta-pixel-booking-tracking.png",
  },
  {
    slug: "google-analytics",
    brands: ["google-analytics"],
    name: "Google Analytics",
    title: "Google Analytics for your booking page",
    description: "Connect Google Analytics 4 or Google Ads to your CalBuz booking page and see which channels bring bookings, with the price and service. On Pro and Team.",
    plan: "Pro",
    intro: "Is it the newsletter, the search ad or the link in your bio that fills your week? Add your Google tag and see which one leads to bookings, not just visits.",
    benefits: [
      ["Visits and bookings together", "Each public booking page counts as a page view, and each booking made there as one generate_lead event."],
      ["With the price", "The event carries the price the client saw, the currency and the service, so you can compare what each channel brings in."],
      ["Google Ads too", "Use an Ads tag with a conversion label, and bookings count as conversions for your campaigns."],
      ["No client details", "CalBuz sends Google no names, emails, phone numbers or notes, and the tag doesn’t run on private pages, such as a client’s booking."],
    ],
    steps: [
      "Copy your measurement ID (G-…) from Google Analytics, or your Google Ads tag ID (AW-…) with its conversion label.",
      "In CalBuz, open Settings → Tracking & tools and paste it into Google tag ID.",
      "Make a test booking and look for generate_lead in Google Analytics.",
      "Mark generate_lead as a key event, so it shows in your reports.",
    ],
    faq: [
      ["Do I need Google Tag Manager?", "No. CalBuz adds the Google tag from the ID you paste."],
      ["Can I use Google Analytics and the Meta Pixel together?", "Yes. They work side by side, each with its own ID."],
      ["Which plan includes it?", "The Google tag and the Meta Pixel are included in CalBuz Pro and Team."],
    ],
    image: "/blog/google-analytics.png",
  },
  {
    slug: "group-bookings",
    name: "Group bookings",
    title: "Group booking software for classes and workshops",
    description: "Take bookings for classes, workshops and group sessions. Set from 2 to 500 seats per time and show clients how many are left. Free on every CalBuz plan.",
    plan: "Free",
    intro: "Eight mats, one instructor, one link. Set how many people fit, and CalBuz takes bookings until the class is full, then stops offering that time.",
    benefits: [
      ["From 2 to 500 seats", "Choose how many people can book the same time, for each service."],
      ["Clients see what’s left", "Every time shows how many seats are left, so nobody signs up for a full class."],
      ["Everyone gets their own booking", "Each client has a confirmation, reminders and a private link to move or cancel. A cancelled seat opens up again."],
      ["Next to your one-to-ones", "Offer private sessions and classes on the same page, with one calendar that keeps them from clashing."],
    ],
    steps: [
      "Open Scheduling in your CalBuz dashboard and choose New service.",
      "Pick Group, then set the length and Seats per time.",
      "Set your hours under Availability.",
      "Share the link to the class, or your whole booking page.",
    ],
    faq: [
      ["Is group booking free?", "Yes. It’s on every plan, with unlimited bookings."],
      ["Can clients pay for a class?", "On Pro you can ask for a deposit when they book, paid straight to you. CalBuz takes no commission."],
      ["Can I run an online class?", "Yes. Connect Google Calendar for Google Meet links or Outlook for Microsoft Teams, and everyone in the class gets the same link. Zoom is on Pro."],
      ["How does a class look in my calendar?", "It’s one event with the number of people in its title. The number changes when someone joins or cancels."],
    ],
    post: "group-bookings-vs-individual-appointments",
    image: "/blog/group-bookings-vs-individual-appointments.png",
  },
  {
    slug: "chatgpt-and-claude",
    brands: ["openai", "claude"],
    name: "ChatGPT and Claude (MCP)",
    title: "Find appointment times in ChatGPT and Claude with MCP",
    description: "Connect ChatGPT, Claude or another MCP client to CalBuz to look up services, check open times and prepare a booking link. Free for public booking pages.",
    plan: "Free",
    planNote: "Asking about your own schedule is on Pro and Team",
    intro: "Clients already ask an AI assistant to plan their week. With the CalBuz MCP server, it can check your real open times and hand them a link with the time filled in.",
    benefits: [
      ["Live availability", "The assistant looks up your public services, prices and open times, up to seven days at once."],
      ["A link, not a surprise", "It prepares a booking link. The client opens it, checks the details and confirms on CalBuz."],
      ["Ask about your own week", "On Pro and Team, connect with your private key and ask what’s on your schedule."],
      ["Client details stay out", "Answers about your schedule have services, times and status, not your clients’ contact details."],
    ],
    steps: [
      "Copy the CalBuz server address from our MCP guide.",
      "In ChatGPT or Claude, add it as a custom connector, without a login for public pages.",
      "Give the assistant your booking page and ask for a time.",
      "Open the link it prepares and confirm the booking.",
    ],
    faq: [
      ["What is MCP?", "The Model Context Protocol, an open standard that lets AI assistants use other services."],
      ["Does it cost anything?", "Looking up public booking pages is free. Reading your own schedule needs a private key, which is on Pro and Team."],
      ["Can the assistant book for the client?", "No. It prepares a link, and the client confirms the booking."],
      ["Which assistants work?", "Any that supports remote MCP servers over Streamable HTTP. In ChatGPT and Claude, custom connectors depend on your plan there."],
    ],
    post: "appointment-scheduling-chatgpt-claude",
    image: "/blog/appointment-scheduling-chatgpt-claude.png",
  },
];
