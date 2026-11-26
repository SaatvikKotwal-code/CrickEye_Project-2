# CrickEye Pro — AI-Powered Cricket Batting Analytics Platform

[![Python](https://img.shields.io/badge/Python-3.10%2B-blue?logo=python&logoColor=white)](https://www.python.org/)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green?logo=node.js&logoColor=white)](https://nodejs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.100%2B-teal?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![YOLOv8](https://img.shields.io/badge/YOLOv8-Pose-orange?logo=ultralytics)](https://ultralytics.com/)
[![PyTorch](https://img.shields.io/badge/PyTorch-2.0%2B-red?logo=pytorch&logoColor=white)](https://pytorch.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Database%20%26%20Auth-emerald?logo=supabase&logoColor=white)](https://supabase.com/)
[![Android](https://img.shields.io/badge/Android-APK%20Included-brightgreen?logo=android&logoColor=white)](assets/CrickEye-Pro.apk)

CrickEye Pro is a comprehensive, broadcast-grade cricket analytics system that transforms standard front-on batting video into deep biomechanical insights, technique classification, delivery pitch maps, and wagon wheels in real time.

---

## 🌟 Key Features

### 1. Multi-Shot Detection & Timeline Segmentation
- **Kinematic Peak Detection**: Uses bilateral wrist velocity and keypoint momentum to reliably detect multiple shots in a single practice session or video clip.
- **Accurate Temporal Boundaries**: Segments each shot into its distinct onset, impact, and follow-through phases.
- **Synchronized Video Playback**: Maintains frame-accurate synchronization with slow-motion impact emphasis.

### 2. Deep Learning Batting Shot Classification
- **AI Technique Recognition**: Identifies classical cricket strokes:
  - **Cover Drive**
  - **Straight Drive**
  - **Pull Shot**
  - **Sweep**
  - **Flick**
- **Independent Inference**: Runs inference on isolated temporal swing windows without global state bleeding or asynchronous race conditions.
- **Top-3 Confidence Metrics**: Provides class probability distributions and confidence scores for every stroke.

### 3. Real-Time HUD Stats & Session Log
- **Letterbox-Centered Placement**: Positioned in the right-hand blank space of the video player, ensuring the batsman, crease, ball path, and pitch remain 100% unobstructed.
- **Hero Prediction Card**: Flashes the predicted shot name and peak bat speed (km/h) at the moment of impact.
- **Cumulative Session Log**: Persistently accumulates all completed shots with clear numbered badges and high-contrast, bold typography.

### 4. Interactive 2D Pitch Map & Delivery Tracking
- **Length Zone Breakdown**: Automatically categorizes balls into standard cricket lengths:
  - **Yorker** (0.0 – 2.0 m)
  - **Full** (2.0 – 4.0 m)
  - **Good Length** (4.0 – 6.0 m)
  - **Back of Length** (6.0 – 8.0 m)
  - **Short** (8.0+ m / Halfway)
- **Live Replay Synchronization**: Each numbered ball appears on the pitch in its length zone as its shot is predicted in the video.
- **Active Focus Halo**: The currently predicted shot's ball pulses with an animated highlight ring on the pitch.

### 5. Biomechanical Pose Analysis
- **17-Keypoint Tracking**: High-accuracy body tracking using YOLOv8-pose.
- **Automatic Stance Detection**: Identifies Left-Hand Batsman (LHB) vs. Right-Hand Batsman (RHB) with confidence scoring.
- **Five Core Biomechanics Scores**:
  1. **Head Stillness & Eye-Line**: Head stability and balance into contact.
  2. **Footwork & Plant Timing**: Front-foot stride timing relative to ball release and impact.
  3. **Swing Symmetry & Path**: Wrist velocity balance and bat plane through the strike zone.
  4. **Impact Quality**: Bat speed at contact vs. deceleration.
  5. **Execution Pairing**: Suitability of the shot chosen against the ball length.

### 6. Interactive Wagon Wheel
- **360° Sector Distribution**: Plots stroke direction across all fielding zones (Off-side, Leg-side, Straight, Behind square).
- **Run & Boundary Mapping**: Visualizes scoring efficiency and boundary percentages.

### 7. AI-Powered Coaching Insights
- **Automated Flaw Detection**: Flags technical errors such as falling head, stiff front leg, early/late foot plant, or cramped pull shot elbows.
- **LLM Coaching Reports**: Contextual recommendations and corrective practice drills tailored to player tendencies.

### 8. Multi-Device & Mobile Ready
- **Web App**: Full responsiveness across desktops, laptops, tablets, and phones.
- **Android App (`CrickEye-Pro.apk`)**:
  - Screen wake-lock to prevent display timeout during net practice.
  - 3-2-1 audio beeps and tactile haptic vibration countdown.
  - Quick camera toggle between front and rear lenses.
  - Physical back-button modal handling.

---

## 🏗️ System Architecture

```
[ Camera / Video Input (Webcam, USB 60/120 FPS, File Upload, Mobile) ]
                              │
                              ▼
        [ YOLOv8 Pose & Keypoint Extraction (17 Points) ]
                              │
                              ▼
    [ Kinematic Motion & Bilateral Wrist Velocity Analysis ]
                              │
             ┌────────────────┴────────────────┐
             ▼                                 ▼
   [ Swing Segmentation ]             [ Stance Classifier ]
   (Onset, Impact, End)                   (RHB / LHB)
             │
             ▼
[ 3D Video Classification Model ]     [ Ball Analytics Engine ]
(Cover, Straight, Pull, Sweep, Flick) (Pitch Zones, Bounce, Speed)
             │                                 │
             └────────────────┬────────────────┘
                              ▼
                 [ Biomechanics Scoring Engine ]
              (Head, Feet, Symmetry, Speed, Line)
                              │
                              ▼
       [ FastAPI WebSocket & REST Streaming Server (Port 8000) ]
       [ Express.js Session & Authentication API (Port 8080) ]
                              │
                              ▼
   [ Interactive Web Dashboard & Native Android App (CrickEye-Pro) ]
```

---

## 📁 Repository Structure

```
CrickEye_Project-2/
├── analyse_session.py        # Core end-to-end video analysis pipeline
├── ball_analytics.py         # YOLO ball tracking, trajectory & pitch bounce modeling
├── pipeline_cache_version.py # Pipeline cache control & versioning
├── run_server.py             # FastAPI convenience startup script (0.0.0.0:8000)
├── index.html                # Main web application dashboard
├── style.css                 # Master application styling & HUD layout
├── App.js                    # Frontend state manager, video player & WebSocket client
├── config.js                 # Frontend API endpoints & Supabase configuration
│
├── backend/                  # Server applications
│   ├── main.py               # FastAPI backend (WebSocket /ws, video streaming, API)
│   ├── server.js             # Express.js backend (sessions, Supabase auth, reports)
│   ├── .env.example          # Template environment configuration
│   └── package.json          # Node.js backend dependencies
│
├── components/               # Frontend modular UI components
│   ├── PitchMap.js           # 2D Canvas & React pitch map renderer
│   ├── ballAnalytics.js      # Ball tracking, length splits & delivery table
│   ├── wagonWheel.js         # Interactive SVG wagon wheel
│   ├── PlayCard.js           # Score breakdown card
│   ├── skeleton.js           # Skeleton loading state manager
│   └── supabase.js           # Supabase client wrapper
│
├── android/                  # Android native app project
│   └── app/src/main/assets/  # Bundled frontend assets for native APK
│
├── assets/                   # Model weights, demo videos & generated analyses
│   ├── yolov8n-pose.pt       # YOLOv8 human pose model
│   ├── crickeye_best.pth     # Batting shot action classifier weights
│   ├── best_ball.pt          # YOLO ball detection weights (optional)
│   └── CrickEye-Pro.apk      # Compiled Android application package
│
├── data/                     # Output session reports and metrics
│   ├── session_report.json   # Latest session output payload
│   └── session_log.csv       # Tabular shot metrics export
│
├── docs/                     # Technical specifications and guides
│   ├── ANALYSIS.md           # Deep dive into biomechanical scoring algorithms
│   ├── ARCHITECTURE.md       # Detailed technical architecture
│   ├── HOW_IT_WORKS.md       # Pipeline processing flow
│   ├── METRICS.md            # Metric definitions & threshold tables
│   └── SETUP_GUIDE.md        # Detailed deployment guide
│
└── tests/                    # Automated unit and integration tests
    ├── test_ball_analytics.py
    ├── test_pipeline.py
    └── test_shot_classifier.py
```

---

## ⚙️ Prerequisites

- **Python**: 3.10 or newer
- **Node.js**: 18.x or newer (LTS recommended)
- **Package Managers**: `pip` and `npm`
- **GPU (Optional)**: NVIDIA GPU with CUDA for accelerated pose estimation and classifier inference (CPU inference is fully supported).

---

## 🚀 Quick Start Guide

### 1. Clone & Set Up Python Environment

```bash
# Navigate to the project directory
cd CrickEye_Project-2

# Create a virtual environment (optional but recommended)
python -m venv venv
# On Windows:
venv\Scripts\activate
# On Linux / macOS:
source venv/bin/activate

# Install Python dependencies
pip install -r requirements.txt
```

### 2. Set Up Node.js Backend

```bash
cd backend
npm install
cd ..
```

### 3. Configure Environment Variables

Create `backend/.env` from the provided example:

```bash
cp backend/.env.example backend/.env
```

Ensure the following variables are configured in `backend/.env`:
```env
PORT=8080
SUPABASE_URL=https://<your-project>.supabase.co
SUPABASE_ANON_KEY=<your-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
```

### 4. Verify Model Weights in `assets/`

Ensure the model weight files are placed in the `assets/` directory:
- `assets/yolov8n-pose.pt` (Pose detection)
- `assets/crickeye_best.pth` (Batting stroke classifier)
- `assets/best_ball.pt` (Ball tracking; optional if `BALL_ANALYTICS_ENABLED=0`)

---

## 🏃 Running the Application

### Option A: Using the Server Runner

```bash
# Starts the FastAPI server on 0.0.0.0:8000
python run_server.py
```

In a second terminal, start the Node.js API:
```bash
cd backend
node server.js
```

### Option B: Manual Service Startup

**Terminal 1 — FastAPI Server (AI Engine, WebSocket & Video Streaming):**
```bash
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

**Terminal 2 — Node.js Backend (Sessions & Authentication API):**
```bash
cd backend
node server.js
```

---

## 🌐 Accessing the Application

- **Web Dashboard**: Open [http://localhost:8000](http://localhost:8000) in any modern web browser.
- **Local Network (Phone / Tablet / Laptop)**: Open `http://<YOUR_LAN_IP>:8000` (e.g. `http://192.168.1.15:8000`) while connected to the same Wi-Fi.
- **WebSocket Feed**: `ws://localhost:8000/ws`
- **Node API Health Check**: [http://localhost:8080/health](http://localhost:8080/health)
- **Android APK**: Download directly from `http://<YOUR_IP>:8000/download/apk` or install `assets/CrickEye-Pro.apk`.

---

## 🧪 Testing & Verification

Run the test suite to verify pipeline integrity:

```bash
# Run unit and regression tests
python -m unittest discover -s tests -p "test_*.py" -v

# Run optional ball analytics integration test
set BALL_INTEGRATION_TEST=1
python -m unittest tests.test_ball_analytics.TestIntegrationBallPipeline -v
```

---

## 📊 Batting Technique Benchmark

For the standard reference validation video, the system autonomously classifies all 6 sequential batting actions without hardcoded labels:

| Shot # | Batting Action | Predicted Label | Length Zone | Impact Timing |
|:---:|:---|:---|:---:|:---:|
| **1** | First Action | **Cover Drive** | Full (3.2 m) | 1.90s |
| **2** | Second Action | **Straight Drive** | Full (2.6 m) | 5.00s |
| **3** | Third Action | **Pull Shot** | Short (7.8 m) | 11.17s |
| **4** | Fourth Action | **Sweep** | Good Length (3.6 m) | 12.97s |
| **5** | Fifth Action | **Flick** | Full (2.3 m) | 15.60s |
| **6** | Sixth Action | **Sweep** | Good Length (3.8 m) | 19.77s |

---

## 🛡️ License

This project is submitted for academic and production evaluation under the CrickEye Pro cricket analytics project. All rights reserved.
