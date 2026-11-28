/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  PORTFOLIO CONTENT — the only file you need to edit to update the website.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *  • Every section of the site reads from the `portfolio` object below.
 *  • Lines marked `TODO` still need your input. Search this file for "TODO".
 *  • Optional fields can be deleted; the UI hides what isn't there.
 *  • Empty arrays (e.g. `certificates: []`) hide the whole section and its nav link.
 *  • Wrap words in *asterisks* in titles to render them in the italic serif accent.
 *
 *  Assets:
 *  • Images live in src/assets/… and are imported below — Astro converts them to
 *    responsive WebP at build time. Replace a photo by overwriting the file with
 *    the same name, or import a new file and update the reference.
 *  • PDFs live in public/documents/… and are linked by path.
 *
 *  See README.md → "Customizing content" for step-by-step examples.
 */
import type { Portfolio } from '../types/portfolio';
import { syncGithubProjects } from '../utils/github';
import dashboardProjects from './projects.json';

import profilePhoto from '../assets/profile/rafli-profile.png';
import graduationPhoto from '../assets/achievements/graduation-2026.jpg';
import dicodingAwsPreview from '../assets/certificates/dicoding-aws-cloud-practitioner.png';
import dicodingProjectManagementPreview from '../assets/certificates/dicoding-project-management.png';
import nfDigitalMarketingPreview from '../assets/certificates/nf-academy-digital-marketing.png';
import nfDataSciencePreview from '../assets/certificates/nf-academy-codeless-data-science.png';

export const portfolio: Portfolio = {
  // ───────────────────────────────────────────────────────── Personal info ──
  personal: {
    fullName: 'Teuku Muhammad Rafli Rashadifa',
    shortName: 'Rafli',
    monogram: 'TMRR',
    role: 'Informatics Engineering Graduate · Digital Marketing & Web',
    email: 'rrashadifa@gmail.com',
    whatsapp: '085163138747',
    whatsappCountryCode: '62',
    whatsappMessage: "Hi Rafli, I found your portfolio and I'd like to talk.",
    availability: 'Open to opportunities',
    photo: {
      src: profilePhoto,
      alt: 'Portrait of Teuku Muhammad Rafli Rashadifa',
      position: '50% 32%',
    },
    languages: ['Indonesian (Native)', 'English (Intermediate)'],
  },

  // ──────────────────────────────────────────────────────────────────── CV ──
  // To update your CV, overwrite public/documents/cv.pdf with the new file.
  // If the file is missing, every "Download CV" button hides itself.
  cv: {
    path: '/documents/cv.pdf',
    downloadName: 'CV-Teuku-Muhammad-Rafli-Rashadifa.pdf',
  },

  // ────────────────────────────────────────────────────────────────── Hero ──
  hero: {
    eyebrow: 'Portfolio',
    headline: 'Websites, shop pages and social content for *small brands*',
    intro:
      'Informatics Engineering graduate with hands-on experience in digital marketing, e-commerce, content creation and building websites for real businesses.',
    primaryCta: { label: 'See projects', href: '#projects' },
    secondaryCta: { label: 'Download CV' },
    disciplines: [
      'Web Development',
      'Software Engineering',
      'Digital Marketing',
      'Content Creation',
      'Data Analytics',
    ],
  },

  // ───────────────────────────────────────────────────────────────── About ──
  about: {
    statement:
      'I sit between two worlds — the *logic* of engineering and the *craft* of communication — and I like building things that need both.',
    paragraphs: [
      "I'm an Informatics Engineering graduate from STT Terpadu Nurul Fikri with hands-on experience in digital marketing, e-commerce, marketplace management, content creation and customer service. I'm detail-oriented, adaptable and a fast learner.",
      "I've managed Shopee and Tokopedia catalogs, run marketplace promotions, monitored sales performance and produced feeds, Reels and short-form video. On the technical side, I build websites and explore software projects — from a live company profile website to a YOLO-based computer vision capstone.",
    ],
    facts: [
      { label: 'Discipline', value: 'Informatics Engineering' },
      { label: 'Education', value: 'STT Terpadu Nurul Fikri' },
      { label: 'Focus', value: 'Marketing · E-Commerce · Web' },
      { label: 'Email', value: 'rrashadifa@gmail.com' },
    ],
  },

  // ──────────────────────────────────────────────────────────────── Skills ──
  // From your CV, plus the tools used in your projects (last group).
  // Icons: see src/utils/icons.ts for the available names.
  skills: [
    {
      title: 'Digital Marketing',
      icon: 'megaphone',
      description: 'Promoting products and brands across social and paid channels.',
      skills: [
        'Social Media Marketing',
        'Content Creation',
        'Copywriting',
        'Digital Promotion',
        'Facebook Ads',
        'Google Ads',
      ],
    },
    {
      title: 'E-Commerce',
      icon: 'shop',
      description: 'Running marketplace stores and keeping catalogs accurate.',
      skills: [
        'Shopee',
        'Tokopedia',
        'Product Listing',
        'Catalog Management',
        'Marketplace Administration',
        'Voucher & Free Shipping',
      ],
    },
    {
      title: 'Creative',
      icon: 'palette',
      description: 'Visuals and short-form video for social media.',
      skills: ['Canva', 'CapCut', 'Product Photo Editing', 'Social Media Feed', 'Reels', 'Short-form Video'],
    },
    {
      title: 'Data & Productivity',
      icon: 'chart',
      description: 'Organizing data and reading sales performance.',
      skills: ['Microsoft Excel', 'Google Sheets', 'Sales Analysis', 'Data Management', 'KNIME Analytics Platform'],
    },
    {
      title: 'Web & Software',
      icon: 'code',
      description: 'Tools from my web, app and research projects.',
      skills: ['YOLO', 'Computer Vision'], // TODO: add the languages/frameworks you use
    },
  ],

  // ────────────────────────────────────────────────────────────── Projects ──
  // Projects are managed from /dashboard and stored in src/data/projects.json.
  projects: [],

  // ──────────────────────────────────────────────────────────── Experience ──
  // Most recent first. Source: CV.
  experience: [
    {
      role: 'Marketplace & E-Commerce',
      organization: 'PT Kinawa Argo International',
      period: '2023 — 2024',
      location: 'North Jakarta, Indonesia',
      description: 'Ran Shopee and Tokopedia marketplace operations, product catalogs and promotional content.',
      highlights: [
        'Managed Shopee and Tokopedia product listings, including product information, pricing, descriptions, specifications and images.',
        'Maintained and organized dozens to hundreds of product listings to keep catalog information accurate and consistent.',
        'Managed marketplace promotional features such as vouchers and free shipping.',
        'Monitored sales performance and reviewed marketplace data to identify product and sales trends.',
        'Created social media feeds, Reels and short-form video content for product promotion.',
        'Used TikTok content and FYP exposure to support product promotion.',
        'Gained practical familiarity with Facebook Ads and Google Ads.',
      ],
      tags: ['Shopee', 'Tokopedia', 'Content', 'Facebook Ads', 'Google Ads'],
      projects: ['bkf-cafe-supplies', 'arenesia'],
    },
    {
      role: 'Online Customer Service',
      organization: 'Total Buah Kalimalang',
      period: '2021 — 2022',
      location: 'East Jakarta, Indonesia',
      description: 'Handled online orders and customer communication for a fruit retailer.',
      highlights: [
        'Handled approximately 25 customer orders per day through WhatsApp and assisted with product and order inquiries.',
        'Managed customer communication about product availability, orders and delivery.',
        'Coordinated deliveries using Lalamove and GoSend, comparing options by cost and customer requirements.',
        'Created and edited promotional banners for discount campaigns and online sales.',
      ],
      tags: ['Customer Service', 'WhatsApp', 'Order Management'],
    },
  ],

  // ───────────────────────────────────────────────────────────── Education ──
  education: [
    {
      institution: 'STT Terpadu Nurul Fikri',
      degree: 'Bachelor of Informatics Engineering',
      period: 'Feb 2022 — Aug 2026',
      location: 'Depok, Indonesia',
      gpa: '3.59 / 4.00',
      description: 'Capstone research on human activity detection and tracking with YOLO.',
    },
  ],

  // ───────────────────────────────────────────── Achievements & milestones ──
  // Add a milestone = add an object here. Empty array hides the section.
  milestones: [
    {
      title: 'Bachelor of Informatics Engineering',
      organization: 'STT Terpadu Nurul Fikri',
      date: 'August 2026',
      year: '2026',
      image: {
        src: graduationPhoto,
        alt: 'Rafli in graduation cap and gown, holding the STT Terpadu Nurul Fikri diploma folder at the graduation ceremony',
        position: '50% 30%',
      },
      caption: 'Bachelor of Informatics Engineering — STT Terpadu Nurul Fikri, August 2026.',
      description:
        'Graduated after four and a half years of Informatics Engineering studies, closing the chapter with a capstone research project on human activity detection and tracking.',
      facts: [
        { label: 'Degree', value: 'Bachelor of Informatics Engineering' },
        { label: 'Study period', value: 'Feb 2022 — Aug 2026' },
        { label: 'GPA', value: '3.59 / 4.00' },
        { label: 'Campus', value: 'Depok, Indonesia' },
      ],
    },
  ],

  // ────────────────────────────────────────────────────────── Certificates ──
  // Add a certificate = add an object here. Empty array hides the section.
  // Most recent first.
  certificates: [
    {
      title: 'Belajar Dasar Manajemen Proyek',
      issuer: 'Dicoding',
      kind: 'Course completion certificate',
      date: 'November 16, 2026',
      validUntil: 'November 16, 2029',
      credentialId: '6RPNORY35X2M',
      credentialUrl: 'https://www.dicoding.com/certificates/6RPNORY35X2M',
      description:
        'Dicoding Academy class on project management fundamentals — the project manager role, project life cycle and methodologies, organizational structure and culture, and a final exam.',
      image: {
        src: dicodingProjectManagementPreview,
        alt: 'Dicoding certificate of completion for Belajar Dasar Manajemen Proyek, awarded to Teuku Muhammad Rafli Rashadifa',
      },
      file: '/documents/certificates/dicoding-project-management.pdf',
      tags: ['Project Management'],
    },
    {
      title: 'Codeless Data Science',
      issuer: 'NF Academy',
      kind: 'Certified Independent Study (Studi Independen Bersertifikat)',
      date: 'December 31, 2025',
      credentialId: '2079/S-SIB/NFA/XII/2025',
      credentialUrl: 'https://sinufia.nfacademy.id/certificate-verification/402ca19c-4d40-4875-b775-56d1f1ecc83f',
      description:
        '900-hour program (Sep – Dec 2025) on data science with KNIME Analytics Platform — data preparation, aggregation and blending, visualization, machine learning (decision trees, regression, random forest), reporting with BIRT and a team data science project.',
      image: {
        src: nfDataSciencePreview,
        alt: 'NF Academy certificate of Certified Independent Study in Codeless Data Science, awarded to Teuku Muhammad Rafli Rashadifa',
      },
      file: '/documents/certificates/nf-academy-codeless-data-science.pdf',
      tags: ['Data Science', 'KNIME', 'Machine Learning'],
    },
    {
      title: 'Digital Marketing',
      issuer: 'NF Academy',
      kind: 'Certified Independent Study (Studi Independen Bersertifikat)',
      date: 'June 25, 2025',
      credentialId: '0947/S-SIB/NFA/VI/2025',
      credentialUrl: 'https://sinufia.nfacademy.id/certificate-verification/1a73b22a-4b71-468d-82e6-82d29522b5c3',
      description:
        '900-hour program (Feb – Jun 2025) covering market research, consumer behavior, branding, graphic and video content, social media and email marketing, web content, SEO and search ads, e-commerce and marketplaces, and a team marketing project.',
      image: {
        src: nfDigitalMarketingPreview,
        alt: 'NF Academy certificate of Certified Independent Study in Digital Marketing, awarded to Teuku Muhammad Rafli Rashadifa',
      },
      file: '/documents/certificates/nf-academy-digital-marketing.pdf',
      tags: ['Digital Marketing', 'Social Media', 'E-Commerce'],
    },
    {
      title: 'Cloud Practitioner Essentials (Belajar Dasar AWS Cloud)',
      issuer: 'Dicoding',
      kind: 'Course completion certificate',
      date: 'June 21, 2024',
      validUntil: 'June 21, 2027',
      credentialId: '98XWLOD40ZM3',
      credentialUrl: 'https://www.dicoding.com/certificates/98XWLOD40ZM3',
      description:
        'Dicoding Academy class on AWS Cloud fundamentals — services, global infrastructure, security, pricing and the AWS Well-Architected Framework (13 hours).',
      image: {
        src: dicodingAwsPreview,
        alt: 'Dicoding certificate of completion for Cloud Practitioner Essentials (Belajar Dasar AWS Cloud), awarded to Teuku Muhammad Rafli Rashadifa',
      },
      file: '/documents/certificates/dicoding-aws-cloud-practitioner.pdf',
      tags: ['Cloud Computing', 'AWS'],
    },
  ],

  // ──────────────────────────────────────────────────────────────── Socials ──
  // Leave `url` empty ("") to hide a link. Order here = order on the site.
  socials: [
    { platform: 'github', label: 'GitHub', url: '' }, // TODO: 'https://github.com/<your-username>'
    { platform: 'linkedin', label: 'LinkedIn', url: '' }, // TODO: 'https://www.linkedin.com/in/<your-handle>'
    { platform: 'instagram', label: 'Instagram', url: '' }, // TODO (optional)
    { platform: 'tiktok', label: 'TikTok', url: '' }, // TODO (optional)
  ],

  // ───────────────────────────────────────────────────────── Section titles ──
  sections: {
    about: {
      label: 'About',
      title: 'Engineer by training, *communicator* by habit.',
    },
    skills: {
      label: 'Skills',
      title: 'A toolkit across *marketing*, commerce and code.',
      intro: 'Grouped by discipline. No made-up percentages — just the tools and practices I work with.',
    },
    projects: {
      label: 'Projects',
      title: 'Selected *work*.',
      intro: 'A mix of web, software, research and marketing projects. Open any card for the details.',
    },
    hobbyProjects: {
      label: 'Hobby Projects',
      title: 'Things I built *for fun*.',
      intro: 'Small experiments made to learn, play and solve problems outside client work.',
    },
    experience: {
      label: 'Experience',
      title: 'Where I have been *working*.',
    },
    education: {
      label: 'Education',
      title: 'Learning the *foundations*.',
    },
    milestones: {
      label: 'Achievements & Milestones',
      navLabel: 'Milestones',
      title: 'Moments that *mattered*.',
    },
    certificates: {
      label: 'Certificates',
      title: 'Courses & *credentials*.',
    },
    contact: {
      label: 'Contact',
      title: "Let's build something *worth sharing*.",
      intro:
        'Recruiters, teams and potential clients — I would love to hear about your project, role or idea. The fastest way to reach me is email or WhatsApp.',
      cta: 'Start a conversation',
    },
  },

  // ─────────────────────────────────────────────────────────────────── SEO ──
  seo: {
    siteUrl: 'https://www.rafliras.site', // main domain on Vercel (no trailing slash) — used for canonical URLs, sitemap, OG and the PDF
    title: 'Teuku Muhammad Rafli Rashadifa — Portfolio',
    titleSuffix: 'Rafli Rashadifa',
    description:
      'Portfolio of Teuku Muhammad Rafli Rashadifa — Informatics Engineering graduate with experience in digital marketing, e-commerce, content creation and web development.',
    keywords: [
      'Teuku Muhammad Rafli Rashadifa',
      'Rafli Rashadifa',
      'Informatics Engineering',
      'Digital Marketing',
      'E-Commerce',
      'Marketplace Management',
      'Content Creation',
      'Web Development',
      'Portfolio',
    ],
    ogImage: '/og-image.png',
    locale: 'en_US',
    lang: 'en',
  },
};

// Projects live in src/data/projects.json — add and edit them at /dashboard.
portfolio.projects.push(...(dashboardProjects as Portfolio['projects']));

// Refresh hobby-project repository metadata during build; editorial content stays local.
portfolio.projects = await syncGithubProjects(portfolio.projects);
