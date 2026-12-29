export const categories = {
  "compare-calbuz": ["Compare CalBuz", "Compare scheduling tools by the work you do, the clients you serve and the price of the features you need."],
  scheduling: ["Scheduling", "Plan realistic appointment lengths, group sizes and breaks with examples you can adapt to your own calendar."],
  "client-communication": ["Client communication", "Find words for the moments before and after a booking, from the first invitation to a missed visit."],
} as const;

export const topics = {
  templates: ["Templates", "Copy and adapt booking invitations, follow-up messages and meeting agendas for your next client conversation."],
  "small-business": ["Small business", "Practical ways to manage a service business with limited staff, shared equipment and a busy calendar."],
  integrations: ["Integrations", "See how calendar connections, video calls and payment tools affect your scheduling workflow."],
} as const;

export const collections = { ...categories, ...topics };

export type Post = {
  slug: string;
  category: keyof typeof categories;
  topics: (keyof typeof topics)[];
  title: string;
  /** Shorter title for search results, when `title` is over 60 characters. */
  seoTitle?: string;
  description: string;
  date: string;
  lead: string;
  sections: {
    heading: string;
    paragraphs: string[];
    table?: { columns: string[]; rows: string[][] };
    sample?: string;
  }[];
  links: [label: string, href: string][];
};

export const posts: Post[] = [
  {
    slug: "white-label-scheduling-software",
    title: "White label scheduling software: what should carry your brand?",
    seoTitle: "White label scheduling software explained",
    description: "Every place a booking tool can show its own name, from the booking page to the dashboard your staff use, and how to check each one.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-29",
    lead: "“White label” sounds like one thing you switch on. In practice a booking tool can show its name in a dozen places, and most people check only the first. Here is where to look, and in which order it matters.",
    sections: [
      {
        heading: "Start with what clients see",
        paragraphs: [
          "Book an appointment with yourself, on your phone, with an email address you don’t use for work. Read every screen and every message like a new client would, and write down each name and logo that isn’t yours.",
        ],
        table: { columns: ["Where", "What to check"], rows: [
          ["Booking page", "Logo, colours, and a badge at the bottom"],
          ["Address", "Your own domain, or the tool’s"],
          ["Link preview", "The picture shown when you share the link in a chat"],
          ["Emails", "The sender’s name and address, and the last line"],
          ["Calendar event", "The title, the notes and the organiser"],
        ] },
      },
      {
        heading: "Then look at the address emails come from",
        paragraphs: [
          "A message can have your logo and still come from somebody else’s address. Clients notice it when they look for your confirmation in their inbox. Sending from your own domain takes a few DNS records, and it’s worth the ten minutes.",
        ],
      },
      {
        heading: "Your staff have a view too",
        paragraphs: [
          "The dashboard is open at the front desk all day, often on a screen that clients can see. A new receptionist learns “our booking system” faster when it has the same name and colour as the sign outside.",
          "It also helps when you run more than one brand. With a different logo and colour on each, nobody adds a booking to the wrong salon.",
        ],
      },
      {
        heading: "Know what will stay",
        paragraphs: [
          "Few tools hide themselves completely, and some places shouldn’t. You want to know who sends your bill, who answers when you ask for help and where you log in. Ask for a list of what stays before you pay for “100% white label”.",
        ],
      },
      {
        heading: "How it works in CalBuz",
        paragraphs: [
          "On Pro and Team, booking pages, link previews, client emails and calendar files carry only your brand, and you can add your own booking domain. On Team, client emails can come from your own address.",
          "Team also puts your brand in the dashboard. Open Settings → White label and tick “Show my brand in the dashboard instead of CalBuz’s”. Your logo, name and colour then replace ours in the menu, on buttons, in the browser tab and on your staff’s schedule. The login page, the phone app’s icon, billing, help and emails to you still say CalBuz.",
        ],
      },
    ],
    links: [["Your brand in the dashboard", "/features/white-label-dashboard"], ["White label for clients", "/features/white-label"], ["Pricing", "/pricing"]],
  },
  {
    slug: "appointment-waiting-list",
    title: "How to run an appointment waiting list that fills cancellations",
    seoTitle: "How to run an appointment waiting list",
    description: "What to ask clients, who to tell first when a time opens, and the words to use, so a cancelled appointment doesn't stay empty.",
    category: "scheduling",
    topics: ["small-business", "templates"],
    date: "2026-12-29",
    lead: "Somebody cancels at nine for eleven o’clock. You know three people who wanted that day, but their names are in three different chats. A waiting list fixes that, as long as it’s quicker to use than the chats.",
    sections: [
      {
        heading: "Ask for days, not only a name",
        paragraphs: [
          "“Call me if something opens” gives you nothing to work with at nine in the morning. Ask three things when the person joins: which service, which days they can come, and whether mornings, afternoons or evenings are possible.",
          "With that, a free time on Thursday afternoon goes only to people who can come on a Thursday afternoon. The rest aren’t bothered, and they go on reading your messages.",
        ],
      },
      {
        heading: "Decide who hears first",
        paragraphs: ["There are three common ways to share out a free time. Pick one and tell people which it is."],
        table: { columns: ["Way", "Good", "Not so good"], rows: [
          ["Ask people one by one", "Fair by order of joining", "The time can pass while you wait for an answer"],
          ["Tell everyone it suits", "Fills quickly, with no waiting", "Some people will be too late"],
          ["Keep it for regulars", "Looks after loyal clients", "New clients stop asking"],
        ] },
      },
      {
        heading: "Be honest in the message",
        paragraphs: ["Say what is free, how to book it, and that others were told too. Nobody minds losing a race they knew about."],
        sample: "Good news: a time for Deep tissue massage has opened on Thursday 14 January at 2:30 PM.\nBook it here: [link]\nWe’ve told everyone it suits, so it goes to whoever books first.",
      },
      {
        heading: "Clean the list",
        paragraphs: ["A list full of people who found another place is worse than none. Remove a request once its last day has passed, and give people an easy way to leave."],
      },
      {
        heading: "How it works in CalBuz",
        paragraphs: [
          "On Pro and Team, open Waiting list and turn it on for your services. Clients who find nothing that suits them choose days and times under the calendar. In a full class they press “Tell me”.",
          "When a booking is cancelled or moved, or you open more hours, everyone the time suits gets an email and the first to book gets it. Changes in a connected Google or Outlook calendar are picked up once a day. On Team, you can also book somebody straight from the list.",
        ],
      },
    ],
    links: [["Waiting list", "/features/waiting-list"], ["Reduce no-shows", "/blog/reduce-appointment-no-shows"], ["Cancellation policy examples", "/blog/appointment-cancellation-policy"]],
  },
  {
    slug: "sell-gift-cards-online",
    title: "How to sell gift cards for your salon, studio or practice",
    seoTitle: "How a small business can sell gift cards",
    description: "Choose amounts, decide how long a card lasts, keep track of what's left on it, and let people order gift cards from your booking page.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-29",
    lead: "Somebody who buys a gift card pays you today and sends you a person you’ve never met. The paper version works until the first one is lost, or until nobody remembers how much was left on it.",
    sections: [
      {
        heading: "Pick amounts that match a visit",
        paragraphs: [
          "Start with what people come for. If your most booked service costs £45, a £50 card covers it with a little left over, and a £40 card means the guest has to pay on their birthday present.",
        ],
        table: { columns: ["Your prices", "Amounts to try"], rows: [
          ["Haircut £35, colour £80", "£35, £80 and £115 for both"],
          ["Massage £45 or £70", "£50, £75 and £100"],
          ["Lesson £30", "£30, £90 and £150"],
        ] },
      },
      {
        heading: "Decide how long a card lasts",
        paragraphs: [
          "No end date is the simplest promise. If you want one, make it generous and write it on the card. Some countries set a minimum time or have other rules for gift cards, so check yours first.",
        ],
      },
      {
        heading: "Write down every use",
        paragraphs: [
          "Each card needs a number or code, an amount, and a line for each time it’s used. Two people at the desk should come to the same answer when a client asks “how much is on it?”",
          "Decide what happens when a visit is cancelled as well. The kind answer is that the money goes back on the card.",
        ],
      },
      {
        heading: "Make buying possible at ten in the evening",
        paragraphs: [
          "Presents are often bought late. If buyers have to come in or phone, some of them will choose something else. Put the link on your booking page, in your Instagram bio and on a small sign at the desk.",
        ],
      },
      {
        heading: "How it works in CalBuz",
        paragraphs: [
          "On Pro and Team, open Gift cards, choose up to six amounts and press “Start selling gift cards”. Buyers order on your booking page and pay you the way you already take money, such as a bank transfer or your own payment link. When you’ve seen the payment, press “Payment received” and the card is emailed.",
          "The code pays for all or part of an online booking, or a visit at the desk, and the rest stays on the card. CalBuz never holds the money and takes no commission.",
        ],
      },
    ],
    links: [["Gift cards", "/features/gift-cards"], ["Taking deposits", "/blog/appointment-deposits"], ["Pricing", "/pricing"]],
  },
  {
    slug: "ask-clients-for-reviews",
    title: "How to ask clients for a review, with messages to copy",
    description: "When to ask for a review, what to write, how to answer a bad one, and why an honest average helps you more than a perfect one.",
    category: "client-communication",
    topics: ["templates", "small-business"],
    date: "2026-12-29",
    lead: "Most happy clients never write a review. It isn’t that they don’t want to. Nobody asked, or the question came three weeks later with a link that needed an account.",
    sections: [
      {
        heading: "Ask the day after",
        paragraphs: [
          "On the day itself people are on their way home. A week later the visit is one of many. The next day is a good middle: they’ve seen the haircut in their own mirror, or slept after the massage.",
          "Ask once. A second message about the same visit costs you more goodwill than a review is worth.",
        ],
        sample: "Hi {name}, thank you for coming yesterday. How was it?\nYour review helps other people decide, and takes a minute: [link]",
      },
      {
        heading: "Ask everybody the same way",
        paragraphs: [
          "It’s tempting to ask only the clients who smiled. Your page then promises something new clients won’t always find. Ask everyone, and offer the link to Google to everyone too.",
        ],
      },
      {
        heading: "Answer a bad one in three sentences",
        paragraphs: [
          "Your answer is for the next reader, not only for the writer. Thank them, say what you’ll do, and take the rest out of public view. Don’t mention anything about their visit that they didn’t write themselves.",
        ],
        sample: "Thank you for telling us. You waited too long and I’m sorry about that; we’ve added a gap between visits on Saturdays. I’d like to make it right: write to me at [email].",
      },
      {
        heading: "Show the whole picture",
        paragraphs: [
          "A page with 4.7 stars and a calm reply to a three-star review looks real. If you do hide a review, because it’s rude or names somebody, don’t let the average pretend it was never written.",
        ],
      },
      {
        heading: "How it works in CalBuz",
        paragraphs: [
          "On Pro and Team, open Reviews and press “Turn on reviews”. Clients are asked by email within a day of their visit, at most once in 90 days. They write from their own booking’s page, so only people who had a booking can leave a review.",
          "You choose whether new reviews show right away or after you’ve looked at them, and you can reply or hide one. The average counts hidden reviews too, and your page says how many aren’t shown.",
        ],
      },
    ],
    links: [["Ratings and reviews", "/features/reviews"], ["Booking page templates", "/features/booking-page-templates"], ["Appointment reminder messages", "/help/appointment-reminder-messages"]],
  },
  {
    slug: "multilingual-booking-page",
    title: "Do you need a booking page in more than one language?",
    description: "How to tell whether your clients want another language, what to translate first, and how to share the right link with the right people.",
    category: "client-communication",
    topics: ["small-business"],
    date: "2026-12-29",
    lead: "A client who speaks some English can read “Pick a time”. “You can cancel free of charge until 24 hours before your appointment” is another matter, and that’s the sentence you need them to understand.",
    sections: [
      {
        heading: "Signs that it’s worth it",
        paragraphs: ["Look at the last month of messages and calls rather than guessing."],
        table: { columns: ["What you notice", "What to do"], rows: [
          ["Clients write to you in another language", "Offer that language"],
          ["A friend or child books for somebody", "Offer the language of the person who comes"],
          ["Tourists ask for prices by message", "Offer the languages you hear most in season"],
          ["Everyone books without questions", "Leave it as it is"],
        ] },
      },
      {
        heading: "Start with what can go wrong",
        paragraphs: [
          "If you only translate a few things, begin with the ones that cost money when they’re misunderstood: the cancellation rule, the deposit, the address and what to bring.",
          "Service names can often stay. “Balayage” is “balayage” in Madrid as well. A short description helps more than a translated name.",
        ],
      },
      {
        heading: "Don’t forget what comes after booking",
        paragraphs: [
          "A page in Spanish followed by a confirmation in English feels like a wrong turn. The confirmation, the reminder and the page for moving a booking should be in the same language as the form.",
        ],
      },
      {
        heading: "Share the link that fits",
        paragraphs: ["A link that opens in one language saves people a step. Use the German one on a German website and the Arabic one in an Arabic advert. On your own door, use the general one."],
      },
      {
        heading: "How it works in CalBuz",
        paragraphs: [
          "Your booking page can be in English, Spanish, French, German, Portuguese, Italian, Arabic or Urdu. Every plan includes one language of your choice. On Pro and Team you can offer several: the page opens in the language of the visitor’s phone or computer when you offer it, and there’s a menu to change it.",
          "Emails to the client come in the language they booked in. Your own texts, such as service names and your booking policy, stay as you wrote them, so write the important ones in the languages you need.",
        ],
      },
    ],
    links: [["Booking pages in eight languages", "/features/booking-page-languages"], ["Scheduling across time zones", "/blog/scheduling-across-time-zones"], ["Share a booking link", "/blog/how-to-share-a-booking-link"]],
  },
  {
    slug: "service-add-ons",
    title: "Service add-ons: offer extras without running late",
    description: "How to choose extras clients want, price them, and give each one the minutes it needs, so a bigger booking doesn't push back your whole day.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-29",
    lead: "“Could you do my eyebrows too?” is a nice question at half past two and a hard one when the next client is sitting there. Offer the extra before the visit and both of you know how long it takes.",
    sections: [
      {
        heading: "Choose a few, and make them easy to say yes to",
        paragraphs: ["Good extras go with something the client is already having. Three or four per service are enough: a long list makes people stop reading."],
        table: { columns: ["Service", "Extra", "Minutes"], rows: [
          ["Haircut", "Deep conditioning", "10"],
          ["Manicure", "Gel finish", "20"],
          ["Massage", "Hot stones", "15"],
          ["Portrait session", "Second outfit", "20"],
          ["Driving lesson", "Pick-up from home", "15"],
        ] },
      },
      {
        heading: "Count the time honestly",
        paragraphs: [
          "Take the time from a normal day, with the washing-up included. An extra that takes 15 minutes but is written down as “quick” makes every visit after it late.",
          "Some extras take no time at all, such as a product to take home. Give those a price and no minutes.",
        ],
      },
      {
        heading: "Show the total before the calendar",
        paragraphs: [
          "The order matters. If clients choose a time first and extras later, the visit may no longer fit. Ask for extras first, then show only the times that are long enough.",
        ],
      },
      {
        heading: "Look again after a month",
        paragraphs: ["Drop the extras nobody takes. If nearly everyone takes one, put it in the service and change the price."],
      },
      {
        heading: "How it works in CalBuz",
        paragraphs: [
          "On Pro and Team, open a service and find Extras. Add up to 12, each with a name, a price or none, and up to 240 minutes. Clients choose them before the time, see the new total, and get only the times that fit.",
          "Discount codes and member prices are for the service itself, and the deposit stays the same. For classes, extras add no time.",
        ],
      },
    ],
    links: [["Service extras", "/features/service-extras"], ["Let clients choose the length", "/blog/let-clients-choose-appointment-length"], ["Gaps between appointments", "/blog/buffer-time-between-appointments"]],
  },
  {
    slug: "invoices-for-appointments",
    title: "Invoices for appointments: what to put on them and when to send them",
    seoTitle: "Invoices for appointments: what to include",
    description: "What an invoice for a visit usually holds, the difference between tax in the price and tax on top, and how to handle a mistake.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-29",
    lead: "Most clients never ask for an invoice. The ones who do, a company paying for coaching or someone claiming a treatment back, ask at the worst moment: at the desk, with the next person waiting.",
    sections: [
      {
        heading: "What usually goes on it",
        paragraphs: ["The rules are different in each country, so treat this as a starting point and check yours, or ask your accountant."],
        table: { columns: ["Part", "Example"], rows: [
          ["Your business", "Name, address and tax number if you have one"],
          ["The client", "Name, or the company that pays, with its address"],
          ["Number and date", "INV-1024, 14 January 2027"],
          ["What was done", "Sports massage, 60 minutes, 12 January 2027"],
          ["Tax", "The rate and the amount, when you charge it"],
          ["Total and what’s left", "£60 paid, nothing to pay"],
        ] },
      },
      {
        heading: "Tax in the price, or on top?",
        paragraphs: [
          "Included means the client pays the price they see, and part of it is tax. With 20% included in £60, the tax is £10. On top means that tax is added: £60 plus 20% is £72.",
          "Whichever you use, show it before people book. A total that grows at the desk feels like a trick, even when it isn’t one.",
        ],
      },
      {
        heading: "Number them, and don’t change them",
        paragraphs: [
          "Give every invoice the next number and never use one twice. If one is wrong, cancel it and make a new one, so that the client and your bookkeeper never hold two versions of the same number.",
        ],
      },
      {
        heading: "Ask who it’s for before the visit",
        paragraphs: ["Company names and addresses are slow to spell out at a desk. Let clients type them on their own phone, from the page of their booking."],
      },
      {
        heading: "How it works in CalBuz",
        paragraphs: [
          "On Pro and Team, open Settings → Tax & invoices. Add up to three taxes with your own names and rates, then your details for the invoice. One press on a booking makes a numbered invoice, or CalBuz can make and email it when the booking is paid in full.",
          "Clients can get their own from their booking page and add their company. You can search all invoices and download them as a CSV file for your bookkeeper. CalBuz doesn’t choose rates for you or send electronic invoices to a tax office.",
        ],
      },
    ],
    links: [["Invoices with tax", "/features/invoices-and-tax"], ["Taking deposits", "/blog/appointment-deposits"], ["Pricing", "/pricing"]],
  },
  {
    slug: "room-and-equipment-scheduling",
    title: "Room and equipment scheduling: stop booking the same room twice",
    seoTitle: "Room and equipment scheduling for clinics",
    description: "Find what really limits your day, count rooms and machines the right way, and let the booking page offer only the times that can work.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-29",
    lead: "Your staff calendar says two therapists are free at three. Your corridor says there’s one treatment room. The calendar isn’t wrong; it just doesn’t know about the room.",
    sections: [
      {
        heading: "Find what you run out of first",
        paragraphs: ["Think of the last time two people needed the same thing at once. That’s what to write down first. For most small businesses it’s one or two things, not twenty."],
        table: { columns: ["Business", "What runs out"], rows: [
          ["Clinic", "Treatment room, ultrasound machine"],
          ["Salon", "Wash basins, colour station"],
          ["Studio", "Reformer beds, the small room"],
          ["Tutoring centre", "Quiet rooms, laptops"],
        ] },
      },
      {
        heading: "Count them, don’t name them",
        paragraphs: [
          "If your two treatment rooms are the same, you have “treatment room, 2”. Nobody has to decide a week ahead which one it will be. Name them separately only when they really differ, such as the room with the lift.",
        ],
      },
      {
        heading: "Add the minutes around the visit",
        paragraphs: [
          "A room isn’t free when the client stands up. It’s free after the sheets are changed. Put that time in as a gap after the service, and the next booking waits for it.",
        ],
      },
      {
        heading: "Work through one day on paper",
        paragraphs: [
          "Say you have two therapists and one room, and massages of 60 minutes with a 15 minute gap. From nine to five that room holds six massages, not the twelve that two people could give. It’s better to know that before you advertise.",
        ],
      },
      {
        heading: "How it works in CalBuz",
        paragraphs: [
          "On the Team plan, open Rooms, add what you have and how many, and tick the services that need it. Clients then see only times when one is free for the whole visit, with its gaps. Moved bookings, weekly visits and the waiting list follow the same rule.",
          "Your front desk is told when something is in use, and the Rooms page shows any day at a glance. Clients never see the names of your rooms.",
        ],
      },
    ],
    links: [["Rooms and equipment", "/features/rooms-and-equipment"], ["Gaps between appointments", "/blog/buffer-time-between-appointments"], ["Clinic queue management", "/blog/clinic-queue-management"]],
  },
  {
    slug: "salon-staff-commission",
    title: "How to work out staff commission in a salon or clinic",
    seoTitle: "How to work out salon staff commission",
    description: "Percentage or fixed amount, with or without tax, discounts and no-shows: the questions to settle first, with a worked example.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-29",
    lead: "Commission is easy until the first question. Was that before the discount? Who gets the colour that two of us did? Answer these once, in writing, and the end of the month gets much quieter.",
    sections: [
      {
        heading: "Settle five questions first",
        paragraphs: ["There’s no single right answer. What matters is that everyone knows yours."],
        table: { columns: ["Question", "A common choice"], rows: [
          ["Before or after tax?", "On the price without tax"],
          ["Before or after a discount?", "On what the client really paid"],
          ["Do extras count?", "Yes, at the same rate"],
          ["Two people, one visit?", "Share it equally"],
          ["No-shows?", "No commission"],
        ] },
      },
      {
        heading: "A worked example",
        paragraphs: [
          "Maya earns 40%. On Tuesday she does a haircut for £48 with 20% tax included, so £40 without tax: that’s £16 for her. Then she and Leo share a £120 colour, also with tax included. Without tax it’s £100, her half is £50, and 40% of that is £20.",
          "Her last client doesn’t come, so nothing is added. For Tuesday Maya earns £36.",
        ],
      },
      {
        heading: "Percentage or fixed amount?",
        paragraphs: [
          "A percentage follows your prices and is easy to explain. A fixed amount for each visit is steadier for short services whose price changes with offers. You can mix them: 40% for most services, and £5 for each fringe trim.",
        ],
      },
      {
        heading: "Change rates from a date",
        paragraphs: ["When somebody gets a better rate, say from which day. Visits before that day keep the old one. Otherwise last month’s figures change after you’ve paid them."],
      },
      {
        heading: "Let people check",
        paragraphs: ["Show each person their list of visits, not only the total. Most questions are about one missing visit, and with a list it takes a minute to find."],
      },
      {
        heading: "How it works in CalBuz",
        paragraphs: [
          "On the Team plan, open Commission and press “Set a rate” next to a person: a percentage or an amount for each visit, with other rates for single services if you like. Figures are without tax, after discounts and with extras, for any week, month or days you choose, with a CSV file.",
          "You decide whether people see their own figures in their schedule. CalBuz works out the amounts; paying your team stays with you.",
        ],
      },
    ],
    links: [["Staff commission", "/features/staff-commission"], ["Round robin scheduling", "/blog/round-robin-scheduling"], ["CalBuz for teams", "/pricing"]],
  },
  {
    slug: "share-booking-notifications-with-team",
    title: "Keep your receptionist informed without sharing your password",
    seoTitle: "Share booking emails with your team",
    description: "Who in your business should hear about bookings, what they should see, and how to send them copies without giving away your login.",
    category: "client-communication",
    topics: ["small-business"],
    date: "2026-12-29",
    lead: "In many small businesses the way to keep someone informed is to give them the owner’s password. It works, and it also gives them your billing, your settings and every client you’ve ever had.",
    sections: [
      {
        heading: "Give each person what their work needs",
        paragraphs: ["Write down who needs to know, and what they do with it. It’s usually less than you think."],
        table: { columns: ["Person", "Needs", "Good solution"], rows: [
          ["Receptionist from an agency", "Who’s coming, changes, phone numbers", "Copies of all booking emails"],
          ["Partner who does one treatment", "Bookings for that treatment", "Copies for that service only"],
          ["Bookkeeper", "Invoices and payments", "A CSV file each month"],
          ["Team member with clients", "Their own day", "Their own schedule"],
        ] },
      },
      {
        heading: "Why forwarding by hand fails",
        paragraphs: [
          "You forward the booking and forget the cancellation. On Friday somebody opens early for a client who told you on Wednesday. Whatever you use, it has to send changes and cancellations as well as new bookings.",
          "A forwarding rule in your mailbox is better, but replies can go to the client by mistake, and it’s easy to forget the rule is there when somebody leaves.",
        ],
      },
      {
        heading: "Ask first, and make it easy to stop",
        paragraphs: ["Booking emails hold clients’ names and phone numbers. Send them only to people who need them for their work, make sure they agreed, and take them off the list on their last day."],
      },
      {
        heading: "How it works in CalBuz",
        paragraphs: [
          "On Pro and Team, open Settings → Email copies, type the address and choose which bookings the person should hear about: all of them or only some services. On Team you can choose by team member too. They get an email asking whether they want the copies, and need no account.",
          "From then on they hear about new bookings, requests, moves, cancellations and payments to check. Replies go to you, not to the client, and each copy has a link to stop them.",
        ],
      },
    ],
    links: [["Copies of booking emails", "/features/booking-email-copies"], ["Slack, Teams and Google Chat", "/features/slack-teams-google-chat"], ["Clinic queue management", "/blog/clinic-queue-management"]],
  },
  {
    slug: "membership-booking-perks",
    seoTitle: "Membership booking: member links, perks and free sessions",
    title: "Membership booking: member links, free sessions each quarter and member discounts",
    description: "How to run membership perks through your booking page: a personal booking link for each member, members-only services, free sessions each quarter and member pricing, kept in sync with your membership system.",
    category: "scheduling",
    topics: ["small-business", "integrations"],
    date: "2026-12-23",
    lead: "A membership is a promise: book with us and you get something better than everyone else. The promise breaks when a member has to email for a discount code, or when staff have to check a spreadsheet before every booking. The perks should apply by themselves, right on the booking page.",
    sections: [
      {
        heading: "What members usually get",
        paragraphs: [
          "Most memberships for coaches, studios, clinics and communities come down to three kinds of perk. Pick the ones that match what you sell, per service.",
        ],
        table: { columns: ["Perk", "Example", "Works well for"], rows: [
          ["Free sessions each quarter", "One free strategy call every quarter", "Communities, coaching programmes, retainers"],
          ["Member discount", "20% off every massage", "Studios, salons, clinics with a monthly plan"],
          ["Members-only service", "A members' clinic hidden from the public page", "Exclusive office hours, priority slots, member events"],
        ] },
      },
      {
        heading: "Give each member their own booking link",
        paragraphs: [
          "The simplest way to know who's a member is a personal link. In CalBuz, every member gets one. When they open it, they see your services with their perks already applied, plus any members-only services, and their email is filled in and fixed on the form.",
          "Because the email can't be changed, a forwarded link doesn't hand the perks to someone else: every booking made through it is made as that member, and their confirmation goes to their own inbox.",
        ],
      },
      {
        heading: "How free sessions and discounts add up",
        paragraphs: [
          "Free sessions are counted per member, per service, per calendar quarter: January to March, April to June, July to September and October to December. When a member has a free session left, the booking page shows it as free, along with how many remain this quarter.",
          "Once the free sessions are used, the member discount applies to the rest of the quarter. A new quarter starts the count again. Services that take a deposit keep their deposit, so a discount never changes what a client has to pay up front, but a free session needs no deposit at all.",
        ],
      },
      {
        heading: "Keep the list in step with your membership system",
        paragraphs: [
          "If people join and leave through your own website, app or community platform, you don't want to update two lists by hand. On the Team plan, the CalBuz Members API lets your system add a member when they join, turn them off when their membership ends, and look anyone up by email or your own member ID.",
          "Adding a member returns their personal booking URL, so your members' area can show a Book button that goes straight to their perks. Turning a member off stops their link at once; their past bookings stay where they are.",
        ],
        sample: "POST /api/v1/members\nAuthorization: Bearer cb_…\n\n{ \"email\": \"sam@example.com\", \"name\": \"Sam Lee\", \"externalId\": \"member-1042\" }",
      },
      {
        heading: "Set it up in CalBuz",
        paragraphs: [
          "Open Members in your dashboard and add a member, or connect the Members API on Team. Then edit a service and open Member perks to choose free bookings per quarter, a member discount or members-only. Member links and perks are on Pro and Team.",
        ],
      },
    ],
    links: [["Members and member perks", "/features/membership-booking"], ["Pricing", "/pricing"]],
  },
  {
    slug: "send-booking-emails-from-your-own-domain",
    seoTitle: "Send booking emails from your own email domain",
    title: "Send booking confirmations and reminders from your own email domain",
    description: "Why booking emails from your own address get trusted and answered, which DNS records make them deliver, and how to set up your own sender for appointment confirmations and reminders.",
    category: "client-communication",
    topics: ["small-business", "integrations"],
    date: "2026-12-23",
    lead: "A client books with Bloom Studio and gets a confirmation from a scheduling company they've never heard of. Some don't open it. Some never see it, because it landed in a tab they don't check. When confirmations and reminders come from your own address, clients recognise them, open them and reply to them.",
    sections: [
      {
        heading: "Why your own address matters",
        paragraphs: [
          "People decide whether to open an email by who it's from. Your business name and your own domain, like hello@bloomstudio.com, match the brand they just booked with. A generic sender doesn't.",
          "Replies matter too. Clients answer reminders with questions like “can I bring my sister?” or “running 10 minutes late”. Those replies should reach you, not disappear into a no-reply mailbox.",
        ],
      },
      {
        heading: "What the DNS records do",
        paragraphs: [
          "Anyone can type any address into the From line, so inboxes check whether the sender is allowed to use that domain. You prove it by adding a few records at the company that manages your domain, such as GoDaddy, Namecheap, Cloudflare or Google.",
        ],
        table: { columns: ["Record", "What it does"], rows: [
          ["Ownership code (TXT)", "Proves you control the domain"],
          ["DKIM (TXT)", "Signs each email so inboxes can tell it really came from you and wasn't changed on the way"],
          ["DMARC (TXT)", "Tells inboxes what to do with mail that claims to be from you but isn't signed"],
        ] },
      },
      {
        heading: "Use a domain you own",
        paragraphs: [
          "You can't verify gmail.com, outlook.com or similar shared domains, because you don't control their DNS. Use an address at your own domain. If you only have a Gmail address today, a domain costs little and also gives you a professional website address and booking link.",
          "Leave any DNS records you already have, such as those for your website or your inbox. The new records sit alongside them.",
        ],
      },
      {
        heading: "Set it up in CalBuz",
        paragraphs: [
          "On the Team plan, open Settings → Email sender, enter the name clients should see and your address, and save. CalBuz shows the exact records to add. Add them, then click Check DNS records; each record shows as found once your domain provider has published it, which can take from a few minutes to a few hours.",
          "Until everything is verified, emails keep going out from CalBuz, so no client misses a confirmation in the meantime. Once verified, confirmations, reminders, changes, cancellations and follow-ups all come from you.",
        ],
      },
    ],
    links: [["Your own email sender", "/features/send-from-your-own-email"], ["Pricing", "/pricing"]],
  },
  {
    slug: "run-multiple-brands-one-booking-account",
    seoTitle: "Manage several brands from one booking account",
    title: "Running more than one business? Manage several brands from one booking account",
    description: "How to run several brands, like a salon and an academy or a clinic and a wellness line, each with its own booking page, services and clients, from one login.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-23",
    lead: "Plenty of owners run more than one business: a salon and a training academy, a physio clinic and a pilates studio, a coaching practice and a podcast with paid calls. Each needs its own booking page and its own clients. Juggling a separate login for each, and remembering which tab you're in, wastes time and causes mistakes.",
    sections: [
      {
        heading: "When separate brands make sense",
        paragraphs: [
          "Keep brands separate when clients shouldn't see one from the other: different audiences, different prices, different names on the door. If it's the same business with a few extra services, one booking page with good service names is simpler.",
        ],
        table: { columns: ["Situation", "One page or several brands?"], rows: [
          ["Salon that also sells training courses", "Several brands: clients and students are different audiences"],
          ["Clinic adding a new treatment", "One page: same clients, one more service"],
          ["Coach with a 1:1 practice and a separate company workshop brand", "Several brands: different names and prices"],
        ] },
      },
      {
        heading: "What each brand keeps to itself",
        paragraphs: [
          "Each brand in CalBuz has its own booking link, business name, logo, colours, services, opening hours, staff, clients, bookings and reminders. A client booking with one brand never sees the other.",
          "A new brand starts with your main workspace's time zone, currency and booking rules, so you only change what's different.",
        ],
      },
      {
        heading: "Switch in one click",
        paragraphs: [
          "Your account menu lists every brand. Pick one and the whole dashboard switches to it: Today, Bookings, Calendar, Team and Settings. There's no logging out and back in.",
        ],
      },
      {
        heading: "Set it up in CalBuz",
        paragraphs: [
          "On the Team plan, open Settings → Brands, enter the new brand's name and booking link, and add it. You can run up to 5 brands, including your main one, all on one Team plan with no extra charge per brand.",
        ],
      },
    ],
    links: [["Several brands, one login", "/features/multiple-brands"], ["Pricing", "/pricing"]],
  },
  {
    slug: "buffer-time-between-appointments",
    seoTitle: "Buffer time between appointments: how much to add",
    title: "Buffer time between appointments: how much to add and how it works",
    description: "How much buffer time to leave between appointments for cleanup, notes or travel, how gaps before and after a booking add up, and how to set them per service without losing bookable time.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-22",
    lead: "Back-to-back bookings look efficient on paper. In practice the chair needs sweeping, the treatment room needs resetting, session notes need writing and the next client arrives while you’re still finishing the last one. A short gap after each appointment fixes that, and clients never see it.",
    sections: [
      {
        heading: "What buffer time is for",
        paragraphs: [
          "A buffer is time your booking page keeps free around an appointment without showing it to the client. The client books a 45-minute session and sees 45 minutes. Your diary blocks 45 minutes plus the gap, so nobody can book straight into your cleanup time.",
          "Most businesses use a gap for one of four things: cleaning and resetting the room or equipment, writing notes or invoices while the session is fresh, travelling between home visits, or simply a few minutes to breathe before the next person.",
        ],
      },
      {
        heading: "Starting points by type of business",
        paragraphs: [
          "There’s no correct number. These are sensible places to start; adjust after a couple of weeks based on how often you ran late.",
        ],
        table: { columns: ["Business", "Gap after", "Why"], rows: [
          ["Hair salon, barber", "10–15 min", "Sweep, clean tools, rebook and take payment"],
          ["Massage, beauty treatments", "15 min", "Change linen and reset the room"],
          ["Clinic, therapist", "10 min", "Write notes before the next patient"],
          ["Coach, consultant (video)", "5–10 min", "Notes and a short break between calls"],
          ["Tutor (online)", "5 min", "Reset materials between students"],
          ["Mobile service, home visits", "20–45 min", "Travel to the next address"],
        ] },
      },
      {
        heading: "Gap before, gap after: how they add up",
        paragraphs: [
          "A gap after keeps time free once the appointment ends. A gap before keeps time free ahead of it, which suits services that need preparation, like mixing colour or setting up equipment. Most businesses only need a gap after.",
          "When two appointments meet, their gaps add together. If a haircut has a 10-minute gap after and a colour has a 10-minute gap before, a colour can’t start until 20 minutes after a haircut ends. Set each gap for what that service needs and the page works out the rest.",
          "A gap before doesn’t push back your first appointment of the day, and a gap after doesn’t stop your last appointment from ending at closing time. Gaps only keep space between appointments.",
        ],
      },
      {
        heading: "Line gaps up with your start times",
        paragraphs: [
          "Your booking page offers start times on a fixed grid, such as every 15 or 30 minutes. If the appointment plus its gap doesn’t fit that grid, you lose time. A 60-minute service with a 15-minute gap, on a 30-minute grid, means the next client can start at 10.30, not 10.15, so 15 minutes sit empty after every booking.",
          "Pick a grid that matches. With starts every 15 minutes, the same service offers 9.00, 10.15, 11.30 and so on, with no time wasted.",
        ],
        table: { columns: ["Service + gap", "Starts every 30 min", "Starts every 15 min"], rows: [
          ["45 + 15 min", "9.00, 10.00, 11.00", "9.00, 10.00, 11.00"],
          ["60 + 15 min", "9.00, 10.30, 12.00", "9.00, 10.15, 11.30"],
          ["50 + 10 min", "9.00, 10.00, 11.00", "9.00, 10.00, 11.00"],
        ] },
      },
      {
        heading: "Setting gaps in CalBuz",
        paragraphs: [
          "Open Services, edit a service and fill in Gap before and Gap after, in minutes (up to 240, in steps of 5). Each service has its own gaps, so a quick trim can have 5 minutes and a colour 15. Gaps are on every plan, including Free.",
          "Gaps also apply around busy times in a connected Google or Outlook calendar. A 15-minute gap after means no one can book a session that runs right up to the start of a meeting in your own calendar.",
          "To change the start-time grid, go to Settings and choose Start times every. Then open your booking page from a signed-out browser and check a typical day to see the times your clients will see.",
        ],
      },
    ],
    links: [["Minimum notice, booking windows and daily limits", "/blog/booking-limits-notice-window"], ["Let clients choose appointment length", "/blog/let-clients-choose-appointment-length"], ["Reduce no-shows", "/blog/reduce-appointment-no-shows"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "free-calendly-alternative",
    title: "The best free Calendly alternative for service businesses",
    description: "Looking for a free Calendly alternative? See what a free scheduling plan should include, where Calendly Free stops, and how CalBuz Free covers unlimited services, bookings and calendar sync.",
    category: "compare-calbuz",
    topics: ["small-business", "integrations"],
    date: "2026-12-21",
    lead: "Most people search for a free Calendly alternative after hitting the same wall: Calendly Free allows one event type. That works for a single intro call. It stops working the day you want to offer a consultation, a full session and a follow-up on the same booking page.",
    sections: [
      {
        heading: "What a free scheduling plan should cover",
        paragraphs: [
          "Before comparing tools, list what your week actually needs. A free plan is only free if you can run your business on it without workarounds like several separate links or a spreadsheet next to your calendar.",
          "For most salons, coaches, tutors and clinics, that means: every service on one page, a calendar connection so you’re never double-booked, confirmations and reminders, and a way for clients to cancel or move a booking themselves.",
        ],
        table: { columns: ["You need", "Calendly Free", "CalBuz Free"], rows: [
          ["Number of services on your page", "One event type", "Unlimited"],
          ["Bookings per month", "Unlimited", "Unlimited"],
          ["Google or Outlook calendar sync", "One calendar", "One calendar"],
          ["Clients cancel or reschedule online", "Yes", "Yes, with your notice rules"],
          ["Invite guests to a booking", "Yes", "Yes, up to 10 guests"],
          ["WhatsApp reminders", "No", "One tap from your own WhatsApp"],
        ] },
      },
      {
        heading: "Where CalBuz Free goes further",
        paragraphs: [
          "CalBuz Free is built for one person running a service business. Publish as many services as you offer, each with its own length, price, questions and limits: minimum notice, how far ahead clients can book, and a cap per day or per week. Clients can add guests to their booking, and each guest gets the invite and calendar file.",
          "Reminders go out by email automatically, and the Reminders page prepares a WhatsApp message for every booking in your client’s language. Tap Send and it opens in your own WhatsApp, with no message fees.",
        ],
      },
      {
        heading: "When it’s worth paying",
        paragraphs: [
          "Upgrade when a feature saves you more time than it costs. On Pro, clients can choose how long a session lasts, WhatsApp reminders go out automatically, you can take deposits and use your own branding. On Team, up to five people share one booking page, with round robin, priorities and a personal link for each person.",
          "Every new account gets Pro free for its first month, with no card needed, so you can test the paid features on real bookings before deciding.",
        ],
      },
      {
        heading: "How to switch in an afternoon",
        paragraphs: [
          "Recreate your services, connect your calendar, and book yourself one test appointment from a signed-out browser. Then swap the link in your Instagram bio, Google Business Profile and email signature. Keep your old link live for a week or two so nobody who saved it is left stranded.",
        ],
      },
    ],
    links: [["Calendly vs. CalBuz in detail", "/blog/calendly-vs-calbuz"], ["TidyCal vs. CalBuz", "/blog/tidycal-vs-calbuz"], ["Switching from Calendly", "/help/calendly-alternative"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "let-clients-choose-appointment-length",
    title: "Let clients choose how long their appointment lasts",
    description: "Offer 30, 60 or 90 minutes on one service instead of three separate ones. When variable appointment lengths make sense, how to price them, and how to set them up.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-21",
    lead: "A tutor offers the same lesson for 30 or 60 minutes. A massage therapist sells 60 and 90. A consultant’s call can be a quick check-in or a deep dive. Listing each length as a separate service clutters the booking page. Letting the client pick the length on one service keeps it simple.",
    sections: [
      {
        heading: "When one service with several lengths works best",
        paragraphs: [
          "Use one service with several lengths when the work is the same and only the time changes: lessons, coaching, massage, consultations, studio hire. Keep separate services when the work itself is different, needs different questions, or has a different price structure. A haircut and a colour are different services; a 30- and 60-minute lesson are one.",
        ],
        table: { columns: ["Business", "Lengths to offer"], rows: [
          ["Tutor", "30, 45 and 60 minutes"],
          ["Massage or physio", "45, 60 and 90 minutes"],
          ["Coach or consultant", "20, 45 and 60 minutes"],
          ["Photo or music studio", "1, 2 and 3 hours"],
        ] },
      },
      {
        heading: "How clients see it",
        paragraphs: [
          "On the booking page, the client first picks how long, then sees only the start times that fit that length. A 90-minute session at the end of the day disappears if it would run past closing, while the 30-minute version stays open. The confirmation, calendar invite and your bookings list all show the length they chose.",
        ],
      },
      {
        heading: "Set it up in CalBuz",
        paragraphs: [
          "On Pro, open a 1:1 service, go to More options and add the other lengths under “Other lengths clients can pick”, separated by commas. The main length stays the default. You can offer up to five extra lengths from 5 minutes to 12 hours.",
          "The price stays the same for every length. If longer sessions cost more, keep them as separate services with their own prices, or charge the difference at the visit.",
        ],
      },
      {
        heading: "Keep the choice short",
        paragraphs: [
          "Two or three options is plenty. More than that slows the client down without adding much. Watch which length people pick most over the first month, then make that the main length so it’s selected by default.",
        ],
      },
    ],
    links: [["Group bookings or individual appointments?", "/blog/group-bookings-vs-individual-appointments"], ["Sell session packages", "/blog/sell-session-packages"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "invite-guests-to-appointments",
    title: "How to let clients bring guests to an appointment",
    description: "Couples sessions, parents at a tutoring call, a colleague on a consultation: let clients add guests to their booking so everyone gets the invite, calendar file and reminders.",
    category: "client-communication",
    topics: ["templates", "small-business"],
    date: "2026-12-21",
    lead: "A parent books a tutoring session and wants the other parent on the call. A client books a consultation and their business partner should be there too. Without guest invites, someone forwards an email, the calendar invite gets lost, and one person turns up at the wrong time.",
    sections: [
      {
        heading: "Who needs guest invites",
        paragraphs: [
          "Any appointment where more than one person on the client’s side should attend: couples or family sessions, wedding planning, tutoring with a parent present, B2B consultations, property viewings and team onboarding calls. The booker stays in charge of the booking; guests just need to know when and where.",
        ],
      },
      {
        heading: "What guests receive in CalBuz",
        paragraphs: [
          "When booking, the client can add up to 10 guest email addresses. Each guest gets their own invitation with a calendar file, the reminder before the appointment, and a note if the time changes or the booking is cancelled. If the appointment has a video link, it’s in their email too.",
          "Guests don’t get the booker’s private link to change or cancel. That keeps one person responsible for the booking, so a guest can’t accidentally cancel it for everyone. You see the guests listed on the booking in your dashboard.",
          "Guest invites are on every plan, including Free, for single appointments and group sessions.",
        ],
      },
      {
        heading: "A line to add to your booking page",
        paragraphs: [
          "Tell clients they can bring someone along, and who usually should. A short sentence in the service description is enough.",
        ],
        sample: "Tutoring: Parents are welcome to join. Add their email under “Invite guests” and they’ll get the link and a reminder.\nCouples session: Add your partner as a guest so you both get the calendar invite.\nConsultation: Bringing a colleague? Add them as a guest when you book.",
      },
      {
        heading: "Plan for the extra people",
        paragraphs: [
          "If guests change how long a session takes, offer a longer length or a separate service. For in-person visits, check your room has space, and put any limit in the service description so clients know before they invite five people.",
        ],
      },
    ],
    links: [["How to share a booking link", "/blog/how-to-share-a-booking-link"], ["Discovery call agenda", "/blog/discovery-call-agenda"], ["Reduce no-shows", "/blog/reduce-appointment-no-shows"]],
  },
  {
    slug: "booking-limits-notice-window",
    seoTitle: "Minimum notice, booking windows and daily limits",
    title: "Minimum notice, booking windows and daily limits: protect your schedule",
    description: "How much notice to ask for, how far ahead clients should book, and when to cap bookings per day or week. Practical settings for salons, clinics, coaches and tutors.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-21",
    lead: "An open booking page can fill your diary in ways you didn’t plan: a client books 20 minutes from now while you’re at lunch, someone grabs a slot eight months out, or you end up with six intense sessions on a Monday. Four simple limits stop that without turning clients away.",
    sections: [
      {
        heading: "The four limits and what they’re for",
        paragraphs: [
          "Each limit answers a different question. Set them once and the booking page only offers times you’re genuinely happy to take.",
        ],
        table: { columns: ["Limit", "Answers", "Typical setting"], rows: [
          ["Minimum notice", "How soon can someone book?", "2–24 hours"],
          ["Booking window", "How far ahead can someone book?", "30–90 days"],
          ["Max a day", "How many of this service per day?", "2–6"],
          ["Max a week", "How many of this service per week?", "5–15"],
        ] },
      },
      {
        heading: "Different limits for different services",
        paragraphs: [
          "One rule rarely fits everything. A quick trim can be booked an hour ahead, but a colour needs a day’s notice to prepare. A free intro call might be limited to five a week so it doesn’t crowd out paid work, while regular sessions stay open.",
          "In CalBuz, set your general notice and booking window in Settings, then override them on any service under More options: Notice (hours) and Book ahead (days). Leave them empty to use your page defaults. Each service can also have a Max a day and a Max a week. Weeks run Monday to Sunday. These limits are on every plan.",
        ],
      },
      {
        heading: "Limits for each person on a team",
        paragraphs: [
          "On Team, each person can also have a daily cap across all their services. When they reach it, the booking page offers the rest of the day’s times with someone else. It’s a simple way to protect a part-time staff member or a practitioner who does physically demanding work.",
        ],
      },
      {
        heading: "Check the result",
        paragraphs: [
          "After changing limits, open your booking page from a signed-out browser and look at the next two weeks. If a time you expected is missing, Help & support explains every reason a time can be hidden, from opening hours to limits and connected calendars.",
        ],
      },
    ],
    links: [["Appointment cancellation policy templates", "/blog/appointment-cancellation-policy"], ["Reduce no-shows", "/blog/reduce-appointment-no-shows"], ["Round robin scheduling", "/blog/round-robin-scheduling"]],
  },
  {
    slug: "team-member-booking-links",
    title: "Give every team member their own booking link",
    description: "Personal booking links let clients book a specific stylist, therapist or coach directly from a bio, business card or email signature, while the team shares one booking page.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-21",
    lead: "Clients often follow a person, not a business. A stylist shares their link on Instagram, a physio adds it to their email signature, a coach prints it on a business card. A personal booking link takes clients straight to that person’s services, already booked with them.",
    sections: [
      {
        heading: "Shared page or personal link?",
        paragraphs: [
          "Keep the main booking page for new clients who just want a good time slot. Use personal links for regulars and for each person’s own marketing. Both feed the same calendar, so there’s no risk of double-booking.",
        ],
        table: { columns: ["Where it’s shared", "Link to use"], rows: [
          ["Business website and Google profile", "Main booking page"],
          ["Staff member’s Instagram bio", "Personal link"],
          ["Email signature or business card", "Personal link"],
          ["Ads for new clients", "Main booking page"],
        ] },
      },
      {
        heading: "How personal links work in CalBuz",
        paragraphs: [
          "On Team, every person gets a link like calbuz.com/yourpage/with/ana. It shows only the services they take, and any booking made from it goes to them. Find each link under Team, in that person’s booking settings, where you can copy it or change the name at the end.",
          "The “Meet the team” section on your booking page links to each person’s page too, so clients browsing the business can jump straight to someone they like.",
        ],
      },
      {
        heading: "Pair links with priorities and caps",
        paragraphs: [
          "Personal links send clients to a person. For everyone else who picks “Anyone available”, set how bookings are shared: least busy that day, round robin taking turns, or round robin evening out the week. Give senior staff high priority to fill their book first, or a new starter low priority while they learn, and set a daily cap for anyone who shouldn’t be overbooked.",
        ],
      },
    ],
    links: [["Round robin scheduling", "/blog/round-robin-scheduling"], ["Salon booking software", "/solutions/salons-and-spas"], ["How to share a booking link", "/blog/how-to-share-a-booking-link"]],
  },
  {
    slug: "appointment-cancellation-policy",
    seoTitle: "Appointment cancellation policy templates",
    title: "Appointment cancellation policy: templates for salons, clinics and coaches",
    description: "How to write a fair appointment cancellation policy, how much notice to ask for, and copy-ready templates for salons, clinics, tutors and coaches. Plus how to enforce it online.",
    category: "client-communication",
    topics: ["templates", "small-business"],
    date: "2026-12-15",
    lead: "A cancellation policy isn’t about punishing clients. It tells them how much notice you need to offer the slot to someone else, and it saves you from deciding case by case. The best policies are short, specific and enforced by your booking system, so nobody has to have an awkward conversation.",
    sections: [
      {
        heading: "What a good cancellation policy includes",
        paragraphs: [
          "Every policy answers four questions: how much notice a client must give to cancel or move, what happens if they cancel later than that, what happens if they don’t turn up, and how to reach you for exceptions. Leave out anything you won’t actually enforce. A rule you ignore teaches clients the policy doesn’t matter.",
          "Match the notice to how easily you can refill the slot. A barber with a waiting list can live with two hours; a 90-minute colour or a first therapy session usually needs 24 to 48 hours.",
        ],
        table: { columns: ["Business", "Typical notice", "Late cancellation"], rows: [
          ["Barber or nail bar", "2–4 hours", "Ask to rebook; repeat late cancels lose online booking"],
          ["Hair colour, spa treatments", "24–48 hours", "Deposit kept"],
          ["Physio, dentist, therapist", "24 hours", "Fee or deposit kept, except emergencies"],
          ["Tutor or coach", "12–24 hours", "Session counted from the package"],
        ] },
      },
      {
        heading: "Copy-ready cancellation policy templates",
        paragraphs: [
          "Adapt the wording and numbers to your business, then put the same text on your booking page, in confirmations and in your reminders. Consistency is what makes a policy feel fair.",
        ],
        sample: "Salon: Please give us 24 hours’ notice to cancel or change your appointment, so we can offer the time to another client. Cancellations within 24 hours and missed appointments forfeit the deposit.\nClinic: If you can’t attend, please cancel at least 24 hours before your appointment. Late cancellations and missed appointments may be charged, except in emergencies.\nCoach or tutor: Sessions can be moved up to 12 hours before they start. Sessions cancelled later, or missed, count as used.",
      },
      {
        heading: "Let the booking system enforce it",
        paragraphs: [
          "In CalBuz, open Settings → Cancellations and changes. Choose whether clients can cancel and reschedule online, how much notice each needs (from one hour up to a week), and how many times a booking can be moved. Add your policy in your own words, and it appears on the booking page and the client’s booking link. These settings are on every plan, including Free.",
          "After the cut-off, the cancel and reschedule buttons close and the client is asked to contact you instead. That turns a late cancellation into a conversation you control, rather than an empty chair you discover at 9 am.",
        ],
      },
      {
        heading: "Pair the policy with reminders and deposits",
        paragraphs: [
          "Most late cancellations are forgetfulness, not bad faith. A reminder the day before, with the link to move the booking, gives clients a chance to cancel within your notice period. For long or high-value appointments, a deposit on Pro gives the policy real weight.",
        ],
      },
    ],
    links: [["WhatsApp reminders", "/features/whatsapp-reminders"], ["How to take appointment deposits", "/blog/appointment-deposits"], ["Reduce appointment no-shows", "/blog/reduce-appointment-no-shows"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "appointment-deposits",
    seoTitle: "How to take deposits for appointments",
    title: "How to take deposits for appointments (and when to ask for one)",
    description: "When to charge a booking deposit, how much to ask for, and how to collect it with bank transfer, PayPal, Stripe payment links or local wallets. A practical guide for service businesses.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-15",
    lead: "A deposit is the simplest no-show insurance a service business has. Clients who have paid something turn up, and those who can’t make it tell you early. The trick is asking for a deposit only where it matters, and making it easy to pay.",
    sections: [
      {
        heading: "When a deposit makes sense",
        paragraphs: [
          "Ask for a deposit when a missed appointment is expensive: long services, first visits from new clients, peak times like Saturdays and Fridays before holidays, and anything you prepare for in advance, such as colour, bridal, photo shoots or custom work. Short, easily refilled appointments usually don’t need one.",
        ],
        table: { columns: ["Appointment", "Deposit?", "Typical amount"], rows: [
          ["30-minute haircut, regular client", "No", "—"],
          ["Full colour or extensions", "Yes", "20–30% of the price"],
          ["Bridal or event booking", "Yes", "25–50%"],
          ["Photography mini session", "Yes", "Full price or a fixed fee"],
          ["First physio or therapy session", "Optional", "A fixed fee"],
        ] },
      },
      {
        heading: "How clients can pay",
        paragraphs: [
          "Clients pay the way they already pay people: a bank transfer, a PayPal.me link, a Stripe Payment Link, a Wise link or, in Pakistan, JazzCash, Easypaisa, SadaPay, NayaPay or Raast. On CalBuz Pro, you add your own payment links and accounts under Integrations → Get paid directly. The money goes straight to you; CalBuz never holds it.",
          "After booking, the client sees how much to pay and where, pays, and taps “I’ve paid”. You check your account and confirm, and the booking shows as paid. You can also allow paying the rest at the visit.",
        ],
      },
      {
        heading: "Set a deposit on a service",
        paragraphs: [
          "Open a service, enter a deposit amount next to the price, and save. Deposits are part of CalBuz Pro. Mention the deposit and what happens to it in your cancellation policy, so clients know the rules before they pay.",
        ],
        sample: "Deposit wording for your booking page:\nA deposit of 25% secures your appointment and comes off the final price. It’s refundable if you cancel at least 48 hours before your appointment.",
      },
      {
        heading: "Keep it friendly",
        paragraphs: [
          "Explain the deposit in one line, say it comes off the final bill, and thank clients for paying it. Most clients understand that a deposit protects the time you keep free for them. Regular clients with a good record can be given a deposit-free service, such as a separate “Returning client” booking type.",
        ],
      },
    ],
    links: [["Appointment cancellation policy templates", "/blog/appointment-cancellation-policy"], ["Salon booking software", "/solutions/salons-and-spas"], ["Photography mini sessions", "/blog/photography-mini-sessions"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "scheduling-across-time-zones",
    seoTitle: "Scheduling appointments across time zones",
    title: "How to schedule appointments across time zones without mistakes",
    description: "Avoid missed calls with international clients: show times in each client’s time zone, handle daylight saving changes and send calendar invites that convert automatically.",
    category: "scheduling",
    topics: ["small-business", "integrations"],
    date: "2026-12-15",
    lead: "“Is that 3 pm your time or mine?” is how international appointments go wrong. Tutors with students abroad, coaches with clients in three countries and consultants who sell online all lose sessions to time zone mix-ups. The fix is to stop converting times by hand.",
    sections: [
      {
        heading: "Why time zone mistakes happen",
        paragraphs: [
          "Most mistakes come from three places: a time written without a zone, a daylight saving change between booking and appointment, and a calendar invite created in the wrong zone. Countries change their clocks on different dates, and some don’t change at all, so a gap that was four hours in March can be five in April.",
        ],
        table: { columns: ["You’re in", "Client is in", "What usually goes wrong"], rows: [
          ["Karachi", "London", "The gap changes when the UK changes its clocks"],
          ["Dubai", "New York", "“Morning” for one is the night before for the other"],
          ["Toronto", "Sydney", "The date is different, not just the hour"],
        ] },
      },
      {
        heading: "Let clients see times in their own zone",
        paragraphs: [
          "A booking page should show your free times in the visitor’s time zone, detected from their device, with a way to change it when they’re travelling. CalBuz does this on every booking page and supports more than 400 time zones. You set your own zone once, and your working hours stay in your local time.",
          "Confirmation emails to clients use the time zone they booked in, and every confirmation includes a calendar file that converts the time automatically in Google Calendar, Outlook or Apple Calendar.",
        ],
      },
      {
        heading: "Sync your calendar to avoid double bookings",
        paragraphs: [
          "Connect Google Calendar or Outlook so busy times block your booking page and new bookings appear in your calendar. With Google Calendar, CalBuz can add a Google Meet link; with Outlook, a Microsoft Teams link. One calendar is free; more calendars and Zoom are on Pro.",
        ],
      },
      {
        heading: "Write times the safe way",
        paragraphs: [
          "When you must write a time in a message, include the zone or the city, and the date. Better still, send the booking link and let the page do the conversion.",
        ],
        sample: "Good: Tuesday 14 January, 15:00 London time (20:00 in Karachi).\nBetter: Here’s my booking page, it shows my free times in your time zone: calbuz.com/yourname",
      },
    ],
    links: [["Scheduling software for tutors", "/solutions/tutors"], ["Prevent double bookings with calendar sync", "/help/calendar-sync"], ["Online tutoring schedule", "/help/online-tutoring-schedule"], ["How to share a booking link", "/blog/how-to-share-a-booking-link"]],
  },
  {
    slug: "clinic-queue-management",
    seoTitle: "Clinic queue management for shorter waits",
    title: "Clinic queue management: shorter waits and a calmer waiting room",
    description: "How a live patient queue works for clinics: ticket numbers, walk-ins alongside appointments, live wait estimates and WhatsApp alerts when it’s nearly a patient’s turn.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-15",
    lead: "In many clinics, an appointment time is only a rough guide. Doctors run late, walk-ins arrive and patients crowd the waiting room for an hour. A live queue doesn’t make the doctor faster, but it tells every patient where they stand, so they can wait in the car, the café or at home instead of in a packed room.",
    sections: [
      {
        heading: "How a live patient queue works",
        paragraphs: [
          "Each confirmed patient gets a ticket number for their doctor and day: online bookings, phone bookings and walk-ins alike. The line follows booked times, and walk-ins are placed at their arrival time, so they slot in fairly between appointments.",
          "Patients open their booking link to see who is being seen now, how many people are ahead of them and an estimated wait that updates on its own. When it’s nearly their turn, about 15 minutes before, they get a WhatsApp message, and if the doctor runs late, the alert moves later too.",
        ],
        table: { columns: ["Time", "What happens"], rows: [
          ["09:00", "Ticket #12 booked online for 10:30 with Dr Amina"],
          ["09:40", "Walk-in added at the front desk as ticket #13"],
          ["10:05", "Dr Amina is running 10 minutes late; the desk adds +10 min"],
          ["10:25", "Ticket #12 gets a WhatsApp turn alert"],
        ] },
      },
      {
        heading: "Run the queue from the front desk",
        paragraphs: [
          "The desk sees today’s line for each doctor and can call the next patient, finish a visit, mark a no-show, put a patient back in line or add a delay. The page refreshes itself every few seconds, so receptionists don’t have to.",
        ],
      },
      {
        heading: "Follow up after the visit",
        paragraphs: [
          "Many patients need a check-up a week or a month later. CalBuz can send a WhatsApp follow-up a set number of days after a completed visit, at a sensible local time, so patients rebook without a phone call.",
        ],
      },
      {
        heading: "Set it up in CalBuz",
        paragraphs: [
          "The clinic queue is part of CalBuz Team, with up to five doctors or therapists. Turn it on in Settings → Clinic queue. Patients opt in to WhatsApp messages when they book, and can reply STOP at any time.",
        ],
      },
    ],
    links: [["Clinic appointment booking software", "/solutions/clinics"], ["WhatsApp reminders", "/features/whatsapp-reminders"], ["Reduce appointment no-shows", "/blog/reduce-appointment-no-shows"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "sell-session-packages",
    title: "How to sell session packages and class packs",
    description: "Sell coaching packages, lesson packs and personal training bundles that clients pay for once and book session by session. Pricing ideas, wording and setup.",
    category: "scheduling",
    topics: ["small-business", "templates"],
    date: "2026-12-15",
    lead: "Selling one session at a time means selling again every week. A package of five or ten sessions gives clients a reason to commit, gives you predictable income, and turns “Should I book again?” into “When’s my next session?”.",
    sections: [
      {
        heading: "Which packages sell",
        paragraphs: [
          "Packages work best when progress takes several sessions: coaching programmes, language lessons, exam prep, personal training, physio courses and skin treatments. Name the package after the result rather than the count, and keep it to two or three options.",
        ],
        table: { columns: ["Business", "Package", "Pricing idea"], rows: [
          ["Personal trainer", "10 sessions", "Price of 9"],
          ["Language tutor", "8 lessons, exam prep", "10% off single lessons"],
          ["Career coach", "4 sessions over 2 months", "Fixed programme price"],
          ["Physiotherapist", "Course of 6 treatments", "Small discount, paid upfront"],
        ] },
      },
      {
        heading: "How clients book from a package",
        paragraphs: [
          "In CalBuz, a package is a service type of its own: you set the number of sessions, the length of each and the total price. The client buys the package and books the first session; they can then book every remaining session from their package link. CalBuz counts what’s used and what’s left, and missed sessions count too.",
          "Session packages are part of CalBuz Pro. Combine them with weekly bookings when clients want the same slot every week.",
        ],
      },
      {
        heading: "Wording that sells the package",
        paragraphs: [
          "Describe what changes by the end, not just the number of sessions, and say how long the package stays valid.",
        ],
        sample: "Spanish exam prep · 8 lessons\nEight 45-minute lessons to get you ready for the B1 exam, with a mock test in lesson 7. Book each lesson when it suits you within three months.",
      },
    ],
    links: [["Scheduling software for coaches", "/solutions/coaches-and-consultants"], ["Class booking for fitness studios", "/solutions/fitness-studios"], ["Group bookings or individual appointments?", "/blog/group-bookings-vs-individual-appointments"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "round-robin-scheduling",
    seoTitle: "Round robin scheduling: share bookings fairly",
    title: "Round robin scheduling: share new bookings fairly across your team",
    description: "What round robin scheduling is, when to use it instead of letting clients pick a person, and how to set it up for salons, clinics and sales teams.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-21",
    lead: "When clients can pick any free staff member, the same two names fill up first and the newest team member waits. Round robin scheduling takes turns: each new booking goes to the next person who is free at that time, so work and income are shared fairly.",
    sections: [
      {
        heading: "Round robin or “choose your stylist”?",
        paragraphs: [
          "Let clients choose a person when the relationship matters: a regular hairdresser, a named therapist, a tutor who knows the student. Use round robin for first visits, quick services and enquiries, where clients care about the time more than the name.",
        ],
        table: { columns: ["Situation", "Best option"], rows: [
          ["Regular client with a favourite stylist", "Client picks the person"],
          ["New client, any available stylist", "Round robin"],
          ["Discovery calls for a sales team", "Round robin"],
          ["Follow-up with the same doctor", "Client picks the person"],
        ] },
      },
      {
        heading: "How round robin works in CalBuz",
        paragraphs: [
          "On Team, each staff member has their own services and hours. Clients choose “anyone available” and see every time at least one person can take. Under Team, choose how those bookings are shared: the least busy person that day, round robin taking turns (each new booking goes to the next free person after whoever got the last one), or round robin evening out the week (whoever has the fewest bookings that week gets it).",
          "Give each person a priority. High-priority people are offered bookings first, and low-priority people only when the others are busy. A daily cap stops anyone being overbooked, and every person has a personal booking link for clients who want them specifically.",
          "Clients who want someone specific can still choose them, and the front desk can assign bookings by hand. Staff reports show how bookings are spread.",
        ],
      },
      {
        heading: "Tips for a fair rotation",
        paragraphs: [
          "Keep everyone’s services and hours up to date, because the rotation only offers people who can actually do the service. Review the staff report monthly: if one person still gets far fewer bookings, check whether their hours line up with the times clients want.",
        ],
      },
    ],
    links: [["Personal booking links for each team member", "/blog/team-member-booking-links"], ["Salon booking software", "/solutions/salons-and-spas"], ["Routing forms", "/features/routing-forms"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "whatsapp-appointment-reminders",
    seoTitle: "WhatsApp appointment reminders without SMS fees",
    title: "WhatsApp appointment reminders: cut no-shows without SMS fees",
    description: "Send appointment reminders on WhatsApp in your client’s language: one tap from your own phone for free, or automatically the day before on Pro. Templates, timing and opt-out explained.",
    category: "client-communication",
    topics: ["small-business", "templates"],
    date: "2026-12-15",
    lead: "Most clients read a WhatsApp message within minutes, while a reminder email can sit unopened until after the appointment. For salons, clinics, tutors and consultants whose clients already chat with them on WhatsApp, a short reminder there is the simplest way to cut no-shows. CalBuz prepares every reminder for you, in your client’s language, and on Pro it can send them on its own.",
    sections: [
      {
        heading: "Two ways to send WhatsApp reminders in CalBuz",
        paragraphs: [
          "On every plan, including Free, the Reminders page lists tomorrow’s confirmed bookings with a ready-made WhatsApp message for each client. Tap Send, WhatsApp opens with the text already written, and you press send from your own number. There are no message fees, and CalBuz ticks off each reminder you open, so you can see who is still left.",
          "On Pro, CalBuz can send reminders for you. Clients choose “Send a WhatsApp reminder for each visit” when they book, and the reminder goes out the day before the visit. Each automatic reminder uses one reminder credit. Email reminders keep going out on their own on every plan, so clients without WhatsApp are covered too.",
        ],
        table: { columns: ["", "Free", "Pro", "Team"], rows: [
          ["One-tap WhatsApp reminders from your phone", "✓", "✓", "✓"],
          ["Messages in English, Spanish, French, Arabic, Urdu or Roman Urdu", "✓", "✓", "✓"],
          ["Edit the message templates", "—", "✓", "✓"],
          ["Automatic reminders the day before (reminder credits)", "—", "✓", "✓"],
          ["Clinic queue tickets and “your turn” alerts", "—", "—", "✓"],
        ] },
      },
      {
        heading: "Write a reminder clients actually act on",
        paragraphs: [
          "A good reminder answers three questions at a glance: what, when and what to do if plans change. Keep it to two or three short lines, put the date and time first, and include the link to reschedule or cancel so a client who can’t make it frees the slot instead of simply not turning up.",
          "On Pro you can rewrite each template in Settings → Messages, for each language you use. Tags such as {name}, {service}, {date}, {time} and {link} are filled in for every client.",
        ],
        sample: "Hi {name}, a reminder of your {service} tomorrow, {date} at {time}.\nNeed to change it? Pick a new time here: {link}\nSee you soon!",
      },
      {
        heading: "Send them at the right time",
        paragraphs: [
          "The evening before works for most appointments: close enough to remember, early enough to rearrange the morning. Automatic reminders go out the day before the visit. With one-tap reminders, open the Reminders page at the same time each day, for example at the end of your last appointment, so it becomes a two-minute habit.",
          "For early-morning bookings or long journeys, pair the WhatsApp reminder with an email reminder. On Pro you can send email reminders at two different times, for example a day and two hours before.",
        ],
      },
      {
        heading: "Consent and opt-out",
        paragraphs: [
          "Automatic WhatsApp messages only go to clients who ticked the reminder box when they booked. Anyone can reply STOP to stop the messages and START to get them again, and CalBuz respects that straight away. One-tap reminders come from your own phone, so they read like a message from you, not from a system.",
        ],
      },
      {
        heading: "Clinics: queue tickets and turn alerts on Team",
        paragraphs: [
          "Clinics on Team can run a live queue. Each patient gets a WhatsApp message with their ticket number and a link to the live queue, and another when it’s nearly their turn, so the waiting room stays calm and nobody misses their call.",
        ],
      },
    ],
    links: [["CalBuz WhatsApp reminders", "/features/whatsapp-reminders"], ["Reduce appointment no-shows", "/blog/reduce-appointment-no-shows"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "routing-forms-appointment-booking",
    title: "Routing forms: send every client to the right appointment",
    description: "Ask two or three questions before someone books, then send them to the right service, teammate, website or message. A step-by-step setup with examples.",
    category: "scheduling",
    topics: ["small-business", "templates"],
    date: "2026-12-15",
    lead: "A new visitor lands on a physiotherapy clinic’s booking page and sees six services. Is a sore knee after running a 30-minute assessment, a sports massage or a referral to the hand specialist? Most people guess, and a wrong guess costs a phone call and a rebooked slot. A routing form asks first and then sends each person straight to the right booking page.",
    sections: [
      {
        heading: "What is a routing form?",
        paragraphs: [
          "A routing form is a short questionnaire that comes before the calendar. The answers decide where the visitor goes next. In CalBuz, a route can open a service’s booking page, preselect a teammate, send the visitor to another website or show a message instead of a calendar.",
          "Routes are checked from the top, and the first one that matches wins. A final “Otherwise” route catches everyone else, so nobody reaches a dead end. Name and email answers carry over to the booking form, so the client doesn’t type them twice.",
        ],
        table: { columns: ["Answer", "Route", "Where the visitor goes"], rows: [
          ["“What brings you in?” is Running injury", "Book a service", "Sports assessment with the sports physio"],
          ["“What brings you in?” is Hand or wrist", "Book a service", "Hand therapy assessment"],
          ["“Insurance provider” contains Bupa", "Show a message", "How to get pre-approval before booking"],
          ["Anything else", "Otherwise", "General 30-minute assessment"],
        ] },
      },
      {
        heading: "Write questions that sort, not questions that collect",
        paragraphs: [
          "Every question should change where someone goes. If an answer never affects the route, move it to the booking form’s own questions or drop it. Two or three questions are usually enough. Multiple choice works best for routing because the answers are predictable.",
          "Use short answer questions with a “contains” rule for things you can’t list in advance, such as a company or school name. A rule like “contains university” catches “Leeds University” and “University of Toronto” alike. Matching ignores capital letters and accents.",
        ],
        sample: "Question 1 (multiple choice): What would you like help with?\nOptions: Running injury · Back or neck pain · Hand or wrist · Not sure yet\nQuestion 2 (short answer, optional): Who is your insurance provider?",
      },
      {
        heading: "Set up a routing form in CalBuz",
        paragraphs: [
          "Open Routing forms in the sidebar and give the form a title. CalBuz starts you with a name question, an email question and one multiple choice question that lists your services, with a route for each. Change the wording, add questions, and point each route where it should go. Use the arrows to reorder questions and the Otherwise route to choose a safe default.",
          "Share the form’s link, add it to your website’s “Book now” button or put it in your Instagram bio. Each response appears under the form with the answers and where the person was sent, which shows you what new clients ask for most. Routing forms are included in Pro. Sending people to a specific teammate needs Team, because that’s where clients can choose who they see.",
        ],
      },
      {
        heading: "Test it like a new client",
        paragraphs: [
          "Open the form in a private browser window and answer it three times: once for each main route and once with answers that match nothing. Check that each run lands on the expected service, that your name and email are already filled in, and that the fallback feels helpful rather than generic.",
          "Look at the responses again after two weeks. If many people choose “Not sure yet”, that’s a sign your service names need plainer wording, or that a short free consultation deserves its own route.",
        ],
      },
    ],
    links: [["CalBuz routing forms", "/features/routing-forms"], ["Compare plans", "/pricing"], ["Set up a booking page", "/help/how-calbuz-works"]],
  },
  {
    slug: "booking-page-templates",
    seoTitle: "Booking page templates that match your brand",
    title: "Booking page templates: design a booking page that matches your brand",
    description: "Choose a booking page template, then set your colour, font, corners, layout and cover. See which template suits a salon, clinic, consultant or studio.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-15",
    lead: "A client who finds you on Instagram has already seen your colours, your photos and your tone. Then they tap “Book” and land on a page that looks like every other scheduling tool. A booking page that feels like the rest of your brand reassures people that they’re in the right place, at the moment they decide whether to pay.",
    sections: [
      {
        heading: "Pick a template by the feeling you want",
        paragraphs: [
          "Each CalBuz template is a starting point with its own font, corners, layout and background. Classic is free and stays clean and neutral. The premium templates on Pro and Team give you a stronger look in one click, and Studio adds a team section for businesses with several staff.",
          "Choose by your clients, not by your favourite colour. A wellness studio’s clients want calm; a nightlife photographer’s clients expect drama. If you’re unsure, preview two templates side by side and ask a regular client which one looks more like you.",
        ],
        table: { columns: ["Template", "Looks like", "Good for", "Plan"], rows: [
          ["Classic", "Clean white cards", "Anyone starting out", "Free"],
          ["Minimal", "Flat, sharp, quiet", "Architects, consultants, agencies", "Pro"],
          ["Bold", "Colourful cover and big tiles", "Fitness, events, creative services", "Pro"],
          ["Soft", "Gentle tints and rounded shapes", "Salons, spas, wellness", "Pro"],
          ["Editorial", "Serif type on warm paper", "Clinics, lawyers, therapists", "Pro"],
          ["Midnight", "Dark with a glow", "Tattoo studios, photographers, DJs", "Pro"],
          ["Studio", "Wide two columns with your team", "Practices with several staff", "Team"],
        ] },
      },
      {
        heading: "Customise colour, font and layout",
        paragraphs: [
          "After choosing a template, change any part of it under Settings → Booking page. Pick an accent colour from the presets or enter your exact brand colour as a hex code. CalBuz checks that white button text stays readable on it and asks for a darker shade if it doesn’t. Then choose a font (DM Sans, Space Grotesk, Nunito or Fraunces), soft, sharp or round corners, a list or tile layout for services, and a cover: a gradient, a colour band or a pattern.",
          "Add a welcome line under your name, such as “Fresh cuts, calm chair” or “Same-week physio appointments in Leeds”. It’s the first sentence a new client reads, so make it specific. Every change shows in a live preview before you save.",
        ],
        sample: "Welcome line ideas:\n• Same-week appointments in central Leeds\n• Free 15-minute intro call before your first lesson\n• Book your chair: cuts, colour and bridal trials",
      },
      {
        heading: "Keep it fast and readable on a phone",
        paragraphs: [
          "Most bookings start on a phone. Use tiles when your services have short descriptions worth reading, and a list when you have many services with similar names. Keep service names under five words and put the duration and price where clients can see them; CalBuz does this for you on every template.",
          "The design follows clients all the way through: the service page, the time picker and the confirmation page all use the same template. If you move from Pro back to Free, the page returns to Classic and your saved design waits for you if you upgrade again.",
        ],
      },
    ],
    links: [["Booking page templates", "/features/booking-page-templates"], ["Compare plans", "/pricing"], ["Salon booking setup", "/help/salon-booking-system"]],
  },
  {
    slug: "slack-hubspot-mailchimp-booking-integrations",
    title: "Send new bookings to Slack, HubSpot and Mailchimp",
    description: "Post bookings to a Slack, Microsoft Teams or Google Chat channel, keep HubSpot contacts and meetings up to date and grow a Mailchimp audience from your booking page.",
    category: "scheduling",
    topics: ["integrations", "small-business"],
    date: "2026-12-15",
    lead: "A consultancy’s receptionist books a discovery call, the sales lead hears about it a day later, and the prospect never makes it into the CRM. Three people did their job and the client still fell through the gap. Connecting your booking page to the tools your team already watches closes that gap without anyone copying details by hand.",
    sections: [
      {
        heading: "Post every booking to your team chat",
        paragraphs: [
          "Connect a Slack, Microsoft Teams or Google Chat channel with an incoming webhook, and CalBuz posts a short message whenever someone books, moves or cancels: the service, the client’s name, the time, the staff member and the booking code. Your team sees changes where they already talk, so nobody has to refresh a calendar.",
          "In Slack, create an Incoming Webhook for the channel. In Microsoft Teams, add the workflow “Post to a channel when a webhook request is received”. In Google Chat, open Apps & integrations → Webhooks. Paste the URL into CalBuz under Integrations → Team chat. CalBuz sends a test message straight away so you know it works.",
        ],
        sample: "New booking: Strategy session with Lina Okafor\nTue 16 Dec, 10:00 · with Sam · #4821",
      },
      {
        heading: "Keep HubSpot contacts and meetings current",
        paragraphs: [
          "When a client books, CalBuz creates or updates the HubSpot contact by email and logs a meeting on their record. If they reschedule, the same meeting moves and is marked rescheduled. If they cancel, it’s marked cancelled. Your pipeline shows real appointments instead of hopeful notes.",
          "In HubSpot, go to Settings → Integrations → Private apps, create an app with the contacts read and write scopes, and paste its token into CalBuz. It works with free HubSpot. Because it’s your own private app, the data goes straight from CalBuz to your account.",
        ],
        table: { columns: ["What happens in CalBuz", "What changes in HubSpot"], rows: [
          ["Client books", "Contact created or updated; meeting logged as scheduled"],
          ["Client reschedules", "Same meeting moves; outcome set to rescheduled"],
          ["Client cancels", "Same meeting marked cancelled"],
        ] },
      },
      {
        heading: "Grow a Mailchimp audience from bookings",
        paragraphs: [
          "Connect Mailchimp with an API key and audience ID, and each client who books with an email address is added to that audience, tagged “CalBuz” and with the service name. You can then send a follow-up campaign to everyone who booked a class, or a seasonal offer to past bridal clients.",
          "CalBuz adds new people as transactional contacts rather than marketing subscribers, because booking an appointment isn’t the same as agreeing to a newsletter. Ask for marketing consent in your own sign-up form or a booking question before you send campaigns.",
        ],
      },
      {
        heading: "Prefer automations? Use n8n, Pipedream, Zapier or Make",
        paragraphs: [
          "If you want a different tool, send booking webhooks to Zapier, Make, n8n Cloud or Pipedream from the Automations page and build your own steps there. Team chat, HubSpot, Mailchimp and webhooks are included in CalBuz Pro.",
        ],
      },
    ],
    links: [["Slack, Teams and Google Chat", "/features/slack-teams-google-chat"], ["HubSpot integration", "/features/hubspot-integration"], ["Mailchimp integration", "/features/mailchimp-integration"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "meta-pixel-booking-tracking",
    title: "How to track booking conversions with the Meta Pixel",
    description: "Add your Meta Pixel to your booking page to measure Facebook and Instagram ads by real bookings, with Schedule and Lead events and without sending client details.",
    category: "scheduling",
    topics: ["integrations", "small-business"],
    date: "2026-12-15",
    lead: "A nail studio spends £10 a day on Instagram ads and gets plenty of profile visits. But did any of those visits turn into a booked set of nails? Without conversion tracking, the ad dashboard can only report clicks. Adding the Meta Pixel to your booking page lets Meta count the bookings themselves.",
    sections: [
      {
        heading: "What CalBuz sends to Meta",
        paragraphs: [
          "Once your Pixel ID is saved, your public booking pages send a PageView. When someone books, CalBuz sends two standard events, Schedule and Lead, with the booking’s price, currency and service name. You can pick either one as the conversion event for a campaign.",
          "CalBuz never sends the client’s name, email, phone number or notes, and the Pixel doesn’t run on private pages, such as a client’s own booking or a member’s link. Each booking is counted once, even if the client reloads the confirmation page.",
        ],
        table: { columns: ["Event", "When it fires", "Details sent"], rows: [
          ["PageView", "A public booking page opens", "The page address"],
          ["Schedule", "A booking is confirmed", "Price, currency, service name"],
          ["Lead", "A booking is confirmed", "Price, currency, service name"],
        ] },
      },
      {
        heading: "Add your Pixel in three steps",
        paragraphs: [
          "In Meta Events Manager, open Data sources and copy your Pixel ID, the long number shown under the Pixel’s name. In CalBuz, go to Settings → Tracking & tools, paste it into Meta Pixel ID and save. Make a test booking, then open Test events in Events Manager to see Schedule and Lead arrive.",
          "In Ads Manager, choose Schedule as the conversion event for campaigns that should fill your calendar. Give the campaign a week before judging it: a handful of bookings is a clue, not a result. Add a line about Meta tracking to your own privacy notice.",
        ],
        sample: "Booking page link for your ad: https://www.calbuz.com/your-studio\nConversion event: Schedule\nCompare: cost per booking, not cost per click",
      },
      {
        heading: "Use Google Analytics as well, or instead",
        paragraphs: [
          "If you also advertise on Google, add your Google tag on the same page in CalBuz. It sends a generate_lead event when someone books, which you can mark as a conversion in Google Analytics or Google Ads. The Meta Pixel and Google tag are included in CalBuz Pro.",
        ],
      },
    ],
    links: [["Meta Pixel for booking pages", "/features/meta-pixel"], ["Compare plans", "/pricing"], ["Share your booking link", "/blog/how-to-share-a-booking-link"]],
  },
  {
    slug: "appointment-scheduling-chatgpt-claude",
    title: "How to find appointment times with ChatGPT or Claude",
    description: "Use the CalBuz MCP server to check a real schedule, compare slots across time zones and send a booking link with the time already selected.",
    category: "scheduling",
    topics: ["integrations", "small-business"],
    date: "2026-12-14",
    lead: "“Can we do Thursday after school?” A parent in London sends this to a tutor in Dubai. The tutor has a 20-minute introduction and a 50-minute lesson on the same booking page. A gap that works for one might be too short for the other. Here’s how to ask an assistant for times the parent can actually book.",
    sections: [
      {
        heading: "Connect your public booking page",
        paragraphs: [
          "Add https://www.calbuz.com/api/mcp as a remote MCP server in a compatible version of ChatGPT or Claude. Choose no authentication for public availability. You’ll find a copy button and instructions for both apps in the CalBuz MCP setup guide below.",
          "MCP stands for Model Context Protocol. It gives the assistant a way to ask CalBuz for live data. Give it the same public page you would share with a new client. You can keep the parent’s name, phone number and private messages out of the conversation.",
        ],
        sample: "Use CalBuz to list the services at [paste your public booking URL]. Which one is the full 50-minute lesson, and how much does it cost?",
      },
      {
        heading: "Ask for two times in the client’s time zone",
        paragraphs: [
          "Specify the date, the city and when the lesson must finish. A 5.30 pm start doesn’t work if the parent needs to leave at 6 pm. CalBuz checks the service duration, buffers, booking rules and connected calendar availability. The assistant can then filter the openings to fit the family’s evening.",
          "For a London family, the difference from Dubai changes with daylight saving time. Ask for both local times and the date in each city. For late appointments, the tutor’s calendar may already be on the next day.",
        ],
        sample: "Find two openings for the 50-minute lesson next Thursday between 4 pm and 6 pm London time. The lesson must finish by 6. Show both London and Dubai times.",
      },
      {
        heading: "Turn the chosen time into a booking link",
        paragraphs: [
          "Once the parent picks an option, ask for a link to that specific slot. CalBuz checks it again and opens the booking form with the time selected. The parent can change the time, answer intake questions and review any deposit before submitting.",
          "The link itself doesn’t reserve the appointment. If another family takes the slot first, CalBuz shows the remaining options. For a service that requires approval, wait for the tutor’s confirmation before treating the lesson as booked.",
        ],
        sample: "Recheck the earlier slot and prepare a CalBuz booking link. Write a one-sentence message with the weekday and London time, asking the parent to confirm through the link.",
      },
      {
        heading: "What can the assistant see?",
        paragraphs: [
          "Anyone with the public booking address can check open times. A tutor who wants to review tomorrow’s appointments can also connect a Pro or Team Bookings API key in a trusted client that supports secure Bearer authentication. Keep that key out of chat.",
        ],
        table: {
          columns: ["Task", "Where it happens"],
          rows: [
            ["Find services and open times", "Public CalBuz MCP tools"],
            ["Prepare a link for a chosen time", "Public CalBuz MCP tools"],
            ["Read booking codes, times and status", "A workspace connection with a valid API key"],
            ["Confirm a booking or make a payment", "The client’s CalBuz booking page"],
            ["Approve or cancel an appointment", "The signed-in CalBuz dashboard"],
          ],
        },
      },
    ],
    links: [["CalBuz MCP setup guide", "/help/mcp"], ["Connect a calendar", "/help/calendar-sync"], ["See CalBuz plans", "/pricing"]],
  },
  {
    slug: "calendly-vs-calbuz",
    seoTitle: "Calendly vs. CalBuz: which scheduling app fits you?",
    title: "Calendly vs. CalBuz: Which scheduling app fits your business?",
    description: "Compare free plans, calendar sync, payments and team pricing for a solo consultant, a sales team and a busy studio.",
    category: "compare-calbuz",
    topics: ["small-business", "integrations"],
    date: "2026-12-13",
    lead: "A consultant with one discovery call and a consultant with three public services face different limits on a free scheduling plan. The first may need a connected calendar more than anything else. The second needs every service visible at once. That difference can decide the choice before you spend a dollar.",
    sections: [
      {
        heading: "Which free plan covers your week?",
        paragraphs: [
          "Both tools let you share a booking link so a client can pick a time. Calendly Free includes one event type and one calendar connection. If your only public offer is a 20-minute introduction and the rest of your week fills up in Google Calendar, that combination is a strong fit.",
          "CalBuz Free lets one person publish unlimited services and take unlimited bookings. You could offer a free consultation, a 45-minute review and a 90-minute workshop with different questions. Connect one Google or Outlook calendar for free. With Google Calendar connected, you can also create Google Meet links.",
          "Think about the last time your schedule changed. If a colleague adding a meeting could make your booking link inaccurate, treat calendar sync as a requirement.",
        ],
        table: {
          columns: ["What you need", "Calendly", "CalBuz"],
          rows: [
            ["One public appointment type", "Free", "Free"],
            ["Multiple active appointment types", "Standard or higher", "Free"],
            ["External calendar connection", "One on Free", "One on Free"],
            ["Reminders", "Automated workflows on Standard", "Email and a manual WhatsApp queue on Free"],
            ["Team scheduling", "Teams includes round robin and routing", "Team includes round robin, priorities, personal links and walk-ins"],
          ],
        },
      },
      {
        heading: "What happens after someone books?",
        paragraphs: [
          "Imagine a new client books a coaching session. You need the meeting on your calendar, a way to collect money and a reminder the day before. Calendly Standard connects to Stripe and PayPal for payments and supports automated reminders. It also connects to HubSpot and Mailchimp, which matters if a meeting starts a sales or marketing process.",
          "CalBuz Pro can add confirmed appointments to Google Calendar or Outlook, create Zoom meetings and track a deposit against the visit price. For a $100 appointment with a $25 deposit, the person at reception needs to know whether the $25 arrived and whether $75 remains. Try that handoff with the person who actually takes payment.",
          "On Free, CalBuz prepares WhatsApp reminders for you to review and send, which leaves room for a personal note. On Pro, clients who opt in get them automatically the day before. Choose a workflow you can run on your busiest day.",
        ],
      },
      {
        heading: "How much do the paid plans cost?",
        paragraphs: [
          "Using published US dollar prices with annual billing, Calendly Standard is $10 per seat per month, or $120 a year for one host. CalBuz Pro is $8 when paid monthly or $80 a year. The annual difference for one person is $40. Check whether each plan includes the integrations you use before comparing that difference with the time you spend on admin.",
          "The calculation changes with four people. Calendly Teams at $16 per seat per month billed annually comes to $768 a year for four paid hosts. CalBuz Team covers up to five staff for $16 per month or $160 a year. These plans serve different kinds of teams. Sales routing and walk-in reception solve very different problems.",
        ],
      },
      {
        heading: "Which tool would we choose?",
        paragraphs: [
          "For a sales team that distributes leads across reps and records meetings in Salesforce, start with Calendly Teams. For a studio where clients request a particular stylist, reception adds walk-ins and staff collect balances at the counter, start with CalBuz Team.",
          "If you work alone, recreate your busiest Tuesday in both tools. Add one appointment outside the scheduler, book two different services and cancel one from the client side. Check which times reopen, which emails arrive and how much you had to enter twice. That small exercise is more useful than comparing a long list of features you may never use.",
        ],
      },
    ],
    links: [["Calendly pricing", "https://calendly.com/pricing"], ["CalBuz pricing", "/pricing"], ["Switching from Calendly", "/help/calendly-alternative"], ["Test calendar sync", "/help/calendar-sync"]],
  },
  {
    slug: "tidycal-vs-calbuz",
    title: "TidyCal vs. CalBuz: Lifetime pricing or a monthly plan?",
    description: "Work through a year of appointment costs, compare payment options and see where recurring classes and in-person visits differ.",
    category: "compare-calbuz",
    topics: ["small-business", "integrations"],
    date: "2026-12-13",
    lead: "A $29 lifetime deal is an easy purchase to justify if it covers your business for years. The harder question is whether the plan you buy on day one still fits after you start taking payments, selling packages or adding a second practitioner.",
    sections: [
      {
        heading: "What can you offer for free?",
        paragraphs: [
          "Both TidyCal and CalBuz let an individual publish multiple booking types and take unlimited bookings on Free. Consider what a client buys. A language teacher might want to sell four lessons in one transaction. A massage therapist may prefer a small deposit now and a balance after the appointment.",
          "TidyCal lists paid, package, recurring and group bookings on Free. If a package is central to your business, try it first. CalBuz Free includes email reminders, a WhatsApp reminder queue, one-time links and custom questions. CalBuz Pro and Team offer multi-session packages. Clients book the first visit and schedule remaining sessions after full payment.",
        ],
        table: {
          columns: ["Decision", "TidyCal", "CalBuz"],
          rows: [
            ["Calendar connections", "One on Free, ten on Individual Lifetime", "One on Free, multiple on Pro and Team"],
            ["Video links", "Automatic links on Individual Lifetime and higher", "Google Meet on Free, Zoom on Pro and Team"],
            ["Selling a series", "Packages on Free", "Session packages on Pro and Team"],
            ["Team workflow", "Agency Lifetime includes round robin", "Team includes round robin, staff choice and walk-ins"],
            ["Removing branding", "Pro", "Pro and Team"],
          ],
        },
      },
      {
        heading: "What does a year of paid bookings cost?",
        paragraphs: [
          "Take a photographer who processes $1,000 a month through Stripe on TidyCal. TidyCal’s pricing table lists a 1% platform fee on Stripe payments for Free and Lifetime plans. That works out to $10 a month, or $120 over a year. Stripe’s own charges are separate.",
          "At that volume, the $29 Individual Lifetime purchase plus the first year of those platform fees totals $149. TidyCal Pro is listed at $99 annually with no platform fee. If you already own Lifetime, leave the $29 out of the next year’s calculation. The fee alone equals $99 at $9,900 of eligible annual volume.",
          "CalBuz Pro costs $80 a year or $8 paid monthly. That figure covers the software subscription. Check your chosen payment method, local availability and processing charges separately. A deposit followed by an in-person balance also changes how much money goes through online checkout.",
        ],
      },
      {
        heading: "Which team workflow do you need?",
        paragraphs: [
          "Suppose a customer asks for the first available appointment. A sales team may want each new lead assigned in turn. A salon may want a regular customer to choose the same stylist every time. TidyCal Agency Lifetime lists round robin and collective meetings at a one-time $79. CalBuz Team includes up to five staff for $16 monthly, with front-desk tools and an anyone-available option.",
          "On CalBuz Team, enable round robin to rotate online bookings among available staff when the client chooses anyone. If walk-ins are common, have your receptionist enter a walk-in and then check what another client can see online.",
        ],
      },
      {
        heading: "Run one complete payment test",
        paragraphs: [
          "Before switching, take one booking through the entire process. Record the agreed price, payment received, balance, cancellation deadline and what the customer sees in the confirmation. Cancel the test appointment and verify the payment record separately.",
          "Choose TidyCal first for prepaid lesson bundles or a lifetime license with automatic meeting links. Try CalBuz first for a service desk that handles deposits, visits and personal WhatsApp follow-ups. Keep existing package records until every prepaid visit has been accounted for.",
        ],
      },
    ],
    links: [["TidyCal pricing and fees", "https://tidycal.com/pricing"], ["CalBuz pricing", "/pricing"], ["Planning a deposit workflow", "/help/tidycal-alternative"]],
  },
  {
    slug: "how-to-share-a-booking-link",
    title: "How to share a booking link without sounding pushy",
    description: "Three messages for a first conversation, a warm introduction and a returning client, with a fallback for people who can’t find a time.",
    category: "client-communication",
    topics: ["templates", "small-business"],
    date: "2026-12-13",
    lead: "“Here’s my calendar” leaves the recipient to figure out what the meeting is for, how long it takes and whether there’s a fee. A useful invitation answers those questions before the reader taps the link.",
    sections: [
      {
        heading: "After a first inquiry",
        paragraphs: [
          "Reply to the question they actually asked before offering a call. If someone wants a quote for a design project, tell them what information you need and what they’ll get from the conversation. Link directly to the introductory service so they don’t have to choose between a free call and a paid review.",
          "Replace the bracketed text below with your own details. Only promise a response time you can keep.",
        ],
        sample: "Hi Maya, I can help with the shop redesign. A free 15-minute call should give me enough detail to estimate the work. You can pick a time here [booking link]. If email is easier, send me your site and target launch date.",
      },
      {
        heading: "After someone introduces you",
        paragraphs: [
          "With a warm introduction, offer a specific time along with your link. Include the date and time zone. The other person can reply in one line, and a link handles the case where your suggestion falls outside their working hours.",
          "When someone accepts your suggested time directly, reserve it yourself before another customer can take the opening. A time you mention in a message is still free on a public calendar.",
        ],
        sample: "Thanks for introducing us, Jo. Lina, could we talk on Thursday, 7 January at 2 pm London time for 20 minutes? If another time suits you better, here are my openings [booking link].",
      },
      {
        heading: "When a regular client is ready to return",
        paragraphs: [
          "Name the service they usually book and mention any change in price or duration. If a client only needs a follow-up, avoid sending them through the full intake process again.",
          "In CalBuz, open Share & embed and copy the public booking address. For a single service, open that service on your public page and check the address in a signed-out window. A private confirmation link can give access to an existing appointment, so keep it out of public messages.",
        ],
        sample: "Hi Alex, the next review takes 30 minutes and costs $45. Here’s the review calendar [booking link]. If none of the times work, send me two afternoons that suit you and I’ll check.",
      },
    ],
    links: [["Add booking to your website", "/help/appointment-scheduling-website"], ["Reminder message templates", "/help/appointment-reminder-messages"]],
  },
  {
    slug: "photography-mini-sessions",
    title: "How many photography mini sessions fit in one morning?",
    description: "Build a three-hour shoot schedule with time for late arrivals, equipment resets and a break before the last family.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-13",
    lead: "A photographer rents a daylight studio from 9 am to noon. At 15 minutes per family, the booking page could advertise twelve sessions. That leaves the photographer exactly zero minutes to open the door, test the light or pack up.",
    sections: [
      {
        heading: "Start with the time you can sell",
        paragraphs: [
          "Take 15 minutes for setup, 15 for packing and 10 for a break out of the 180-minute rental. That leaves 140 minutes. Give each family 15 minutes on camera and allow five minutes to wipe down props, reset the backdrop and welcome the next family.",
          "Seven 20-minute blocks fit exactly. The five-minute reset after the last family is included. If you also need time to take payments or choose prints, measure it at a rehearsal and reduce capacity before you advertise.",
        ],
        table: { columns: ["Time", "Plan"], rows: [
          ["9:00–9:15", "Set up, test light and take a reference shot"],
          ["9:15–10:35", "Four starts at 9:15, 9:35, 9:55 and 10:15"],
          ["10:35–10:45", "Break and equipment check"],
          ["10:45–11:45", "Three starts at 10:45, 11:05 and 11:25"],
          ["11:45–noon", "Pack up and return the key"],
        ] },
      },
      {
        heading: "Make the booking page match the studio",
        paragraphs: [
          "Show the client a 15-minute session. In CalBuz, use Gap after for the five-minute reset. Restrict the day to the two shooting windows. Check the actual starts offered in the public calendar before promising specific times, since slot intervals and existing appointments can reduce the number available.",
          "Use one booking per family even when several people appear in the photo. A group booking with multiple seats would let unrelated families reserve the same starting time. Ask how many people will attend so you can plan the framing.",
        ],
      },
      {
        heading: "Decide what happens when someone is late",
        paragraphs: [
          "Put the arrival instructions beside the directions. Tell families where they can wait and what happens if they miss their slot. If the building has a locked entrance, assign someone to meet clients or extend the reset allowance.",
          "At $85 per family, seven bookings earn $595 before expenses. Reserving one slot for overruns costs up to $85 in potential sales. Compare that with the studio’s overtime charge and the risk of rushing the last family.",
        ],
        sample: "Please arrive five minutes early and wait in the lobby. Your camera time ends 15 minutes after the booked start so the next family can begin on time. If you’re delayed, text us before you arrive.",
      },
    ],
    links: [["Set up service durations and gaps", "/help/how-calbuz-works"], ["Check calendar conflicts", "/help/calendar-sync"]],
  },
  {
    slug: "reduce-appointment-no-shows",
    title: "How to reduce appointment no-shows and measure what worked",
    description: "Track missed appointments separately from late cancellations, then test one change to your reminders over four weeks.",
    category: "client-communication",
    topics: ["small-business", "templates"],
    date: "2026-12-13",
    lead: "A missing client and a cancellation two days in advance both leave a gap on the calendar. Only one gives you a reasonable chance to fill it. Count them separately before you decide whether you need more reminders or a different policy.",
    sections: [
      {
        heading: "Pick one definition for the month",
        paragraphs: [
          "For this example, a no-show is a client who didn’t attend and gave no notice. Count completed appointments and no-shows in the denominator. Keep cancellations and rescheduled appointments in separate columns. When an appointment moves, count the original as moved and record the outcome on the new date.",
          "If 72 clients attended, eight missed their visits without warning and ten cancelled, the no-show rate is eight divided by 80, or 10%. Using all 90 reservations instead would produce 8.9%. Write the definition beside your numbers so you compare like with like next month.",
        ],
        table: { columns: ["Four-week example", "Before", "After"], rows: [
          ["Attended", "72", "76"], ["Missed without notice", "8", "4"], ["No-show rate", "10%", "5%"], ["Late cancellations", "2", "6"],
        ] },
      },
      {
        heading: "Look for the friction behind the numbers",
        paragraphs: [
          "In the example, the no-show rate fell by five percentage points, but the number of missed visits plus late cancellations stayed at ten. If none of those openings were refilled, the business still lost ten slots. Track how many times you found a replacement too.",
          "Read the last few messages from late clients. If several people asked where to park, add directions. If remote clients missed a call after the clocks changed, confirm the time zone. If clients reply too late, test an earlier reminder with a simple way to contact you.",
        ],
        sample: "Hi Nina, your appointment at North Studio is Friday at 11 am. The entrance is on Pine Street beside the bakery. If you need to change the time, please reply by Wednesday at 11 am so we can offer it to someone else.",
      },
      {
        heading: "Change one thing at a time",
        paragraphs: [
          "For the next four weeks, use the new wording with the same appointment type and keep the send time fixed. Record whether the reminder was actually sent. CalBuz sends scheduled email reminders automatically, while WhatsApp messages require someone to review and send them.",
          "Compare weeks with similar demand. A school holiday or a run of bad weather can change attendance without any change in your reminders. Treat a handful of bookings as a clue and keep tracking before making a deposit mandatory for everyone.",
        ],
      },
    ],
    links: [["More email and WhatsApp templates", "/help/appointment-reminder-messages"], ["Scheduling across time zones", "/help/online-tutoring-schedule"]],
  },
  {
    slug: "discovery-call-agenda",
    title: "A 20-minute discovery call agenda for consultants",
    description: "Ask two questions before a call, spend the time on a real decision and leave with a next step both sides understand.",
    category: "scheduling",
    topics: ["templates", "integrations"],
    date: "2026-12-13",
    lead: "A prospect wants a website redesign by next month. Ten minutes into the call you learn that their real problem is a broken booking form. A short discovery call should uncover that distinction while there’s still time to act on it.",
    sections: [
      {
        heading: "Ask for a decision and a deadline",
        paragraphs: [
          "Add two questions to your booking form. Ask what visitors should be able to do after the project and whether anything has to be live by a particular date. Leave space for the client to say they’re unsure. You can work through the details together.",
          "Name the service “20-minute project fit call” and explain that you’ll agree on a sensible next step. Set the price to zero if the conversation is free. On a connected CalBuz account, choose Zoom as the location and check that a test confirmation includes the meeting link.",
        ],
      },
      {
        heading: "Give each part of the call a job",
        paragraphs: [
          "Open by repeating the goal in the client’s words. Ask them to walk through the last time the problem happened. A real example gives you a sequence of actions to investigate and can reveal that the original request is much larger than necessary.",
          "If the problem needs technical investigation, stop before promising a fixed price. Explain what you would check, what access it needs and what the client would receive from a paid review.",
        ],
        table: { columns: ["Minutes", "Question"], rows: [
          ["0–3", "What would make this conversation useful today?"],
          ["3–10", "Can you show me the last time a visitor tried to book?"],
          ["10–15", "What have you tried, and who needs to approve a change?"],
          ["15–18", "Would a repair, a review or a redesign best address this?"],
          ["18–20", "Who will send what, and by when?"],
        ] },
      },
      {
        heading: "Protect five minutes for a useful recap",
        paragraphs: [
          "Add a five-minute gap after the call. Write down the decision, the owner and the deadline while the details are clear. If you’re waiting on the client, make that explicit and give them a safe way to share an example without customer records or passwords.",
          "Send a follow-up link only if another conversation has a clear purpose. When the next step is a written quote, giving a delivery date may be all the client needs.",
        ],
        sample: "Thanks, Sam. We agreed to check the mobile booking form first. Please send a screenshot with customer details hidden by Tuesday. I’ll send a repair estimate by Thursday. We can revisit the redesign after that.",
      },
    ],
    links: [["Connect Zoom to CalBuz", "/integrations/zoom"], ["Set up a booking page", "/help/how-calbuz-works"]],
  },
  {
    slug: "group-bookings-vs-individual-appointments",
    title: "Group bookings or individual appointments? A capacity guide",
    description: "Decide when a time slot needs seats, a specific staff member or a shared room. Test your setup before opening registration.",
    category: "scheduling",
    topics: ["small-business"],
    date: "2026-12-13",
    lead: "Eight people in a pottery class, a family of eight sitting for a portrait and eight clients getting haircuts can all arrive at 10 am. They need three different booking setups. Count the independent reservations you want to accept at that time.",
    sections: [
      {
        heading: "Who can claim the next place?",
        paragraphs: [
          "If a stranger can join the same activity at the same time, use a group booking. A pottery teacher with eight wheels can offer up to eight places. In CalBuz, choose a group service and set Seats per time to the number of separate places you can offer.",
          "A family portrait uses one reservation even if eight relatives attend. Choose an individual service and ask for the number of people in a booking question. The family has reserved the whole photographer’s time.",
        ],
        table: { columns: ["Scenario", "Unit to book", "Limit to check"], rows: [
          ["Pottery workshop", "One seat per learner", "Wheels and supervision"],
          ["Private family portrait", "One session per family", "Photographer and studio"],
          ["Three stylists", "One appointment per stylist", "Available staff and chairs"],
        ] },
      },
      {
        heading: "Look for the resource that runs out first",
        paragraphs: [
          "A room that holds twelve people with eight wheels and one teacher comfortable supervising six beginners has a practical capacity of six. If the teacher needs a wheel for demonstrations, seven wheels remain for students. Six is still the limit.",
          "For one-to-one appointments, assign the staff who perform each service. If two practitioners share one treatment room, stagger their hours or reserve the room separately. A staff calendar alone can miss a room conflict.",
        ],
      },
      {
        heading: "Try to book the last seat twice",
        paragraphs: [
          "Before advertising a new group service, create a test session with two seats. Take one confirmed reservation, then check from a second signed-out window that the time is still available. Take the second seat and refresh the public page. A third client should no longer be able to reserve that time.",
          "Cancel just one reservation and verify that exactly one place returns. Check that the other client still has a confirmed appointment. Finally, return the service to its real capacity and remove the test bookings before publishing your link.",
        ],
      },
    ],
    links: [["Salon staff scheduling", "/help/salon-booking-system"], ["Plan online group lessons", "/help/online-tutoring-schedule"]],
  },
];

export function postsFor(slug: string) {
  return posts.filter((post) => post.category === slug || post.topics.some((topic) => topic === slug));
}

export function readMinutes(post: Post) {
  const text = [post.lead, ...post.sections.flatMap((section) => [
    section.heading, ...section.paragraphs, section.sample, section.table?.rows.flat().join(" "),
  ])].join(" ");
  return Math.ceil(text.trim().split(/\s+/).length / 200);
}
