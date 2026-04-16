# XPlan AI — Complete Deployment Guide
## For someone with no coding experience

---

## What you will have when finished
- Your app live at a URL like `https://xplanai.onrender.com`
- API keys stored securely on the server — nobody can see them
- Free hosting with SSL (the padlock icon — means it's encrypted)
- Takes about 30–45 minutes total

---

## WHAT YOU NEED BEFORE STARTING
1. A GitHub account (free) — github.com
2. A Render account (free) — render.com
3. Your Anthropic API key (starts with `sk-ant-`)
4. Your OpenAI API key (starts with `sk-`) — only if you use ChatGPT model
5. VS Code installed on your laptop ✓ (you already have this)
6. Node.js installed — download from nodejs.org (choose LTS version)

---

## PART 1 — INSTALL NODE.JS (5 minutes)

1. Go to **nodejs.org**
2. Click the big green button that says **"LTS"** (recommended)
3. Download and install it (click Next → Next → Install — all defaults)
4. When done, open VS Code
5. In VS Code, go to **Terminal → New Terminal** (top menu)
6. Type this and press Enter:
   ```
   node --version
   ```
7. You should see something like `v20.11.0` — means it worked ✓

---

## PART 2 — SET UP YOUR PROJECT FOLDER (5 minutes)

1. On your laptop, create a new folder on your Desktop called **`xplanai-server`**

2. Copy these files INTO that folder:
   - `server.js`
   - `package.json`
   - `.gitignore`
   - The `public` folder (which contains `index.html`)

   Your folder should look like this:
   ```
   xplanai-server/
   ├── server.js
   ├── package.json
   ├── .gitignore
   └── public/
       └── index.html
   ```

3. Open VS Code
4. Go to **File → Open Folder**
5. Select the `xplanai-server` folder you just created
6. Click **Select Folder**

---

## PART 3 — TEST IT ON YOUR LAPTOP (5 minutes)

1. In VS Code, go to **Terminal → New Terminal**

2. Type this and press Enter (installs the required packages):
   ```
   npm install
   ```
   You will see a lot of text scrolling — this is normal. Wait for it to finish.

3. Create a test environment file. In the terminal, type:
   ```
   echo ANTHROPIC_API_KEY=your-key-here > .env
   ```
   Replace `your-key-here` with your actual Anthropic API key.

4. Install dotenv for local testing:
   ```
   npm install dotenv
   ```

5. Add this line at the very top of server.js (open server.js in VS Code, click line 1):
   ```
   require('dotenv').config();
   ```

6. Start the server:
   ```
   node server.js
   ```
   You should see: `XPlan AI server running on port 3000`

7. Open your browser and go to: `http://localhost:3000`
   Your app should appear and work fully ✓

8. Press **Ctrl+C** in the terminal to stop the server when done testing.

---

## PART 4 — PUSH TO GITHUB (10 minutes)

GitHub is where you store your code safely in the cloud. Render will read from GitHub to deploy your app.

### Step 4a — Create a GitHub account (if you don't have one)
1. Go to **github.com**
2. Click **Sign up**
3. Follow the steps (free account)

### Step 4b — Install Git
1. Go to **git-scm.com**
2. Download and install Git (all defaults — just click Next)
3. Restart VS Code after installing

### Step 4c — Create a new repository on GitHub
1. Log into GitHub
2. Click the **+** icon (top right) → **New repository**
3. Name it: `xplanai-server`
4. Set it to **Private** ← IMPORTANT (keeps your code private)
5. Do NOT tick any checkboxes
6. Click **Create repository**
7. GitHub will show you a page with commands — leave this open

### Step 4d — Push your code from VS Code
1. Back in VS Code terminal, type these one at a time, pressing Enter after each:
   ```
   git init
   git add .
   git commit -m "Initial XPlan AI deployment"
   git branch -M main
   ```
2. Copy the command from GitHub that starts with `git remote add origin` and paste it in the terminal, press Enter
3. Then type:
   ```
   git push -u origin main
   ```
4. VS Code may ask you to log into GitHub — follow the prompts
5. Refresh your GitHub page — you should see your files there ✓

---

## PART 5 — DEPLOY ON RENDER (10 minutes)

Render is the free hosting service that will run your server 24/7.

### Step 5a — Create a Render account
1. Go to **render.com**
2. Click **Get Started for Free**
3. Sign up with your GitHub account (easiest option)

### Step 5b — Create a new Web Service
1. On the Render dashboard, click **New +** → **Web Service**
2. Click **Connect account** next to GitHub if asked
3. Find your `xplanai-server` repository and click **Connect**

### Step 5c — Configure the service
Fill in these fields:

| Field | Value |
|---|---|
| Name | `xplanai` (or any name you like) |
| Region | Choose closest to you |
| Branch | `main` |
| Runtime | `Node` |
| Build Command | `npm install` |
| Start Command | `node server.js` |
| Instance Type | **Free** |

### Step 5d — Add your API keys (THIS IS THE SECURITY PART)
1. Scroll down to **Environment Variables**
2. Click **Add Environment Variable**
3. Add this:
   - Key: `ANTHROPIC_API_KEY`
   - Value: paste your Anthropic API key (sk-ant-...)
4. If you use ChatGPT model, add another:
   - Key: `OPENAI_API_KEY`
   - Value: paste your OpenAI API key (sk-...)
5. Click **Save**

### Step 5e — Deploy
1. Click **Create Web Service**
2. Render will start building your app — you'll see logs scrolling
3. Wait 3–5 minutes
4. When you see **"Your service is live"** or a green tick, it's done ✓
5. Your app URL will be shown at the top — something like `https://xplanai.onrender.com`

---

## PART 6 — TEST YOUR LIVE APP (2 minutes)

1. Click the URL Render gives you
2. Your XPlan AI app should open in the browser
3. Try generating a story — it should work
4. The API key is NOT visible anywhere in the browser ✓

---

## IMPORTANT NOTES

### Free tier limitations
- Render's free tier **sleeps after 15 minutes of inactivity**
- The first visit after sleeping takes **30–60 seconds** to wake up
- After that it runs normally
- To avoid this, you can set up a free "ping" service at **uptimerobot.com** that pings your URL every 14 minutes to keep it awake

### Updating your app in future
When you make changes to your app:
1. Replace the `public/index.html` file with the new version
2. In VS Code terminal, type:
   ```
   git add .
   git commit -m "Update app"
   git push
   ```
3. Render will automatically detect the change and redeploy — takes 2–3 minutes

### Security checklist ✓
- [ ] GitHub repository is set to **Private**
- [ ] API keys are ONLY in Render's Environment Variables
- [ ] The `.gitignore` file includes `.env` (so your local test key never goes to GitHub)
- [ ] Never paste your API key directly into any code file
- [ ] Never share your Render dashboard with others

### If something goes wrong
- Check the **Logs** tab on your Render dashboard — it shows any errors
- The most common issue is the API key not being set — double check Environment Variables

---

## QUICK REFERENCE — Commands you'll use

| What | Command |
|---|---|
| Install packages | `npm install` |
| Run locally | `node server.js` |
| Stop local server | `Ctrl + C` |
| Push update to GitHub | `git add . && git commit -m "Update" && git push` |

---

## SUPPORT

If you get stuck on any step, share the exact error message you see and which step you're on.
