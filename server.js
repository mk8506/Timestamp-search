import express from 'express';
//import { getSubtitles } from 'youtube-captions-scraper';
import {
  getSubtitles,
  getVideoDetails,
  Subtitle,
} from 'youtube-caption-extractor';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/captions', async (req, res) => {
  try {
    const { videoId } = req.query;
    
    const subtitles = await getSubtitles({
      videoID: videoId,
      lang: 'en' // 또는 'en', 원하는 언어
    });
    
    res.json({ success: true, subtitles });
  } catch (error) {
    console.error('Error fetching subtitles:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.listen(3001, () => {
  console.log('Server running on http://localhost:3001');
});