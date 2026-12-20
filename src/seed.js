import "dotenv/config";
import mongoose from "mongoose";
import { pathToFileURL } from "url";
import { User } from "./models/user.model.js";
import { Video } from "./models/video.model.js";
import { Comment } from "./models/comment.model.js";
import { Like } from "./models/like.model.js";
import { Subscription } from "./models/subscription.model.js";
import { Playlist } from "./models/playlist.model.js";

const DEMO_USERS = [
  {
    username: "novastudio",
    email: "nova@viostream.dev",
    fullName: "Nova Studio",
    avatar:
      "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=256&q=80",
    coverImage:
      "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1400&q=80",
    password: "demo1234",
  },
  {
    username: "pulsebeats",
    email: "pulse@viostream.dev",
    fullName: "Pulse Beats",
    avatar:
      "https://images.unsplash.com/photo-1527980965255-d3b416303d12?auto=format&fit=crop&w=256&q=80",
    coverImage:
      "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=1400&q=80",
    password: "demo1234",
  },
  {
    username: "pixelquest",
    email: "pixel@viostream.dev",
    fullName: "PixelQuest",
    avatar:
      "https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?auto=format&fit=crop&w=256&q=80",
    coverImage:
      "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1400&q=80",
    password: "demo1234",
  },
  {
    username: "elenavlogs",
    email: "elena@viostream.dev",
    fullName: "Elena Vlogs",
    avatar:
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=256&q=80",
    coverImage:
      "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1400&q=80",
    password: "demo1234",
  },
];

const VERIFIED_MP4_URLS = [
  "https://vjs.zencdn.net/v/oceans.mp4",
  "https://media.w3.org/2010/05/sintel/trailer.mp4",
  "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
];

const SAMPLE_VIDEOS = [
  {
    ownerUsername: "novastudio",
    title: "Building a Graphite Violet Design System from Scratch | UI/UX Design",
    description:
      "In this deep-dive technology and design walkthrough, we craft a dark-mode Graphite Violet interface with crisp typography, glass surfaces, and subtle 3D depth.",
    videoFile: VERIFIED_MP4_URLS[0],
    thumbnail:
      "https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=900&q=80",
    duration: 428,
    views: 18420,
    daysAgo: 1,
  },
  {
    ownerUsername: "pulsebeats",
    title: "Midnight Synthwave Session — Ambient Electronic Music Mix",
    description:
      "Late-night analog synthesizer music session for deep focus, coding, and creative flow. Recorded live with modular gear.",
    videoFile: VERIFIED_MP4_URLS[1],
    thumbnail:
      "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=900&q=80",
    duration: 653,
    views: 42900,
    daysAgo: 2,
  },
  {
    ownerUsername: "pixelquest",
    title: "Next-Gen Unreal Engine 5 Lighting | Gaming Graphics Breakdown",
    description:
      "Exploring real-time Lumen reflections and atmospheric fog in modern gaming environments. Full frame-by-frame performance analysis.",
    videoFile: VERIFIED_MP4_URLS[1],
    thumbnail:
      "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=900&q=80",
    duration: 888,
    views: 95300,
    daysAgo: 3,
  },
  {
    ownerUsername: "novastudio",
    title: "Full-Stack MERN Architecture & React Performance Coding Guide",
    description:
      "Learn how to structure scalable React + Vite applications with Axios token refresh, clean component boundaries, and zero-lag rendering.",
    videoFile: VERIFIED_MP4_URLS[0],
    thumbnail:
      "https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=900&q=80",
    duration: 596,
    views: 31200,
    daysAgo: 2,
  },
  {
    ownerUsername: "elenavlogs",
    title: "48 Hours in Kyoto — Minimalist Travel & Street Photography Vlogs",
    description:
      "Walking through quiet bamboo groves, neon alleys, and hidden coffee bars in Kyoto. Shot on 35mm prime lens.",
    videoFile: VERIFIED_MP4_URLS[2],
    thumbnail:
      "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=900&q=80",
    duration: 734,
    views: 64100,
    daysAgo: 4,
  },
  {
    ownerUsername: "pulsebeats",
    title: "Lo-Fi Beats to Study & Ship Code | 100% Royalty-Free Music",
    description:
      "Warm vinyl crackle, Rhodes chords, and mellow drums for your late-night coding and education sessions.",
    videoFile: VERIFIED_MP4_URLS[0],
    thumbnail:
      "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=900&q=80",
    duration: 512,
    views: 112400,
    daysAgo: 5,
  },
  {
    ownerUsername: "pixelquest",
    title: "Indie Gaming Devlog #12: Boss AI & Combat Juice",
    description:
      "Adding hit-stop, camera shake, and violet particle trails to make melee combat feel responsive and weighty.",
    videoFile: VERIFIED_MP4_URLS[1],
    thumbnail:
      "https://images.unsplash.com/photo-1552820728-8b83bb6b773f?auto=format&fit=crop&w=900&q=80",
    duration: 365,
    views: 27800,
    daysAgo: 1,
  },
  {
    ownerUsername: "novastudio",
    title: "The Future of AI Hardware & Local LLMs | Technology Deep Dive",
    description:
      "Benchmarking consumer GPUs and unified memory workstations for running open-weight models locally.",
    videoFile: VERIFIED_MP4_URLS[0],
    thumbnail:
      "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=80",
    duration: 480,
    views: 53900,
    daysAgo: 3,
  },
  // Shorts (duration <= 60s)
  {
    ownerUsername: "novastudio",
    title: "3 CSS Tricks for Glassmorphism in 30 Seconds #Shorts",
    description:
      "Quick coding & design tip: backdrop-filter blur, subtle violet borders, and layered shadows.",
    videoFile: VERIFIED_MP4_URLS[2],
    thumbnail:
      "https://images.unsplash.com/photo-1633356122544-f134324a6cee?auto=format&fit=crop&w=600&q=80",
    duration: 28,
    views: 89400,
    daysAgo: 1,
  },
  {
    ownerUsername: "pulsebeats",
    title: "Instant Bassline Groove on Analog Synth #Shorts",
    description: "Dialing in a punchy sub-bass patch in under 45 seconds. Music production quick tip.",
    videoFile: VERIFIED_MP4_URLS[0],
    thumbnail:
      "https://images.unsplash.com/photo-1598488035139-bdbb2231ce04?auto=format&fit=crop&w=600&q=80",
    duration: 42,
    views: 51200,
    daysAgo: 1,
  },
  {
    ownerUsername: "pixelquest",
    title: "Insane Parry Timing in Boss Rush Mode #Shorts",
    description: "Zero-damage boss clear with frame-perfect parries. Gaming highlight clip.",
    videoFile: VERIFIED_MP4_URLS[1],
    thumbnail:
      "https://images.unsplash.com/photo-1538481199705-c710c4e965fc?auto=format&fit=crop&w=600&q=80",
    duration: 19,
    views: 134000,
    daysAgo: 2,
  },
  {
    ownerUsername: "elenavlogs",
    title: "Golden Hour Train Ride Through Tokyo #Shorts",
    description: "Captured on my evening commute. Pure Tokyo vibes.",
    videoFile: VERIFIED_MP4_URLS[2],
    thumbnail:
      "https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?auto=format&fit=crop&w=600&q=80",
    duration: 35,
    views: 76500,
    daysAgo: 2,
  },
  {
    ownerUsername: "novastudio",
    title: "Desk Setup Tour 2026 — Graphite Violet Edition #Shorts",
    description: "Minimalist dual-monitor technology & coding workspace.",
    videoFile: VERIFIED_MP4_URLS[0],
    thumbnail:
      "https://images.unsplash.com/photo-1593640408182-31c70c8268f5?auto=format&fit=crop&w=600&q=80",
    duration: 54,
    views: 61800,
    daysAgo: 1,
  },
];

export async function seedDatabase() {
  const userMap = new Map();

  for (const u of DEMO_USERS) {
    let existing = await User.findOne({ username: u.username });
    if (!existing) {
      existing = await User.create(u);
      console.log(`Created demo user: @${u.username}`);
    } else {
      console.log(`Demo user already exists: @${u.username}`);
    }
    userMap.set(u.username, existing);
  }

  const createdVideos = [];
  for (const v of SAMPLE_VIDEOS) {
    const owner = userMap.get(v.ownerUsername);
    let existing = await Video.findOne({ title: v.title, owner: owner._id });
    if (!existing) {
      const createdAt = new Date(Date.now() - v.daysAgo * 24 * 60 * 60 * 1000);
      existing = await Video.create({
        videoFile: v.videoFile,
        thumbnail: v.thumbnail,
        title: v.title,
        description: v.description,
        duration: v.duration,
        views: v.views,
        isPublished: true,
        owner: owner._id,
        createdAt,
        updatedAt: createdAt,
      });
      console.log(`Created video: ${v.title}`);
    } else if (existing.videoFile !== v.videoFile || existing.thumbnail !== v.thumbnail) {
      existing.videoFile = v.videoFile;
      existing.thumbnail = v.thumbnail;
      await existing.save();
      console.log(`Updated video media: ${v.title}`);
    }
    createdVideos.push(existing);
  }

  // Seed subscriptions between demo users
  const usernames = DEMO_USERS.map((u) => u.username);
  for (let i = 0; i < usernames.length; i++) {
    const subscriber = userMap.get(usernames[i]);
    const channel = userMap.get(usernames[(i + 1) % usernames.length]);
    await Subscription.updateOne(
      { subscriber: subscriber._id, channel: channel._id },
      { $setOnInsert: { subscriber: subscriber._id, channel: channel._id } },
      { upsert: true }
    );
  }

  // Seed sample comments & likes
  const sampleComments = [
    "The Graphite Violet aesthetic on this is unreal!",
    "Cleanest breakdown I've seen all week. Subscribed!",
    "That lighting transition at 0:15 hit so nicely.",
    "Saved straight to my Watch Later playlist.",
  ];

  for (let i = 0; i < createdVideos.length; i++) {
    const video = createdVideos[i];
    const commenter = userMap.get(usernames[(i + 1) % usernames.length]);
    const existingComments = await Comment.countDocuments({ video: video._id });
    if (existingComments === 0) {
      await Comment.create({
        content: sampleComments[i % sampleComments.length],
        video: video._id,
        owner: commenter._id,
      });
    }

    for (const uname of usernames.slice(0, 3)) {
      const liker = userMap.get(uname);
      await Like.updateOne(
        { video: video._id, likedBy: liker._id },
        { $setOnInsert: { video: video._id, likedBy: liker._id } },
        { upsert: true }
      );
    }
  }

  // Seed a public playlist on Nova Studio
  const nova = userMap.get("novastudio");
  const existingPl = await Playlist.findOne({
    owner: nova._id,
    name: "Graphite Violet Picks",
  });
  if (!existingPl && createdVideos.length >= 4) {
    await Playlist.create({
      name: "Graphite Violet Picks",
      description: "Curated design, music, and technology showcases.",
      isPublic: true,
      owner: nova._id,
      videos: createdVideos.slice(0, 4).map((v) => v._id),
    });
    console.log("Created demo playlist: Graphite Violet Picks");
  }

  console.log("Seeding complete!");
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  mongoose
    .connect(process.env.MONGODB_URI)
    .then(async () => {
      console.log("Connected to MongoDB");
      await seedDatabase();
      await mongoose.disconnect();
    })
    .catch((err) => {
      console.error("Seed error:", err);
      process.exit(1);
    });
}
