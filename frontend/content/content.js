// =============================================================================
// YouTube Timestamp Search - Content Script
// YouTube 페이지에서 자막을 추출하고 검색 기능을 제공합니다
// =============================================================================
//import { getSubtitles } from 'youtube-captions-scraper'; //error

(function() {
  'use strict';

  // 전역 변수
  let transcripts = [];
  let currentVideoId = null;
  let searchUI = null;
  let fuse = null;

  // =============================================================================
  // 1. 초기화 및 YouTube 감지
  // =============================================================================

  function init() {
    console.log('[Timestamp Search] 확장 프로그램 시작');
    
    // URL 변경 감지 (YouTube는 SPA이므로 URL 변경 감지 필요)
    let lastUrl = location.href;
    new MutationObserver(() => {
      const url = location.href;
      if (url !== lastUrl) {
        lastUrl = url;
        onUrlChange();
      }
    }).observe(document, { subtree: true, childList: true });

    // 초기 로드
    onUrlChange();
  }

  function onUrlChange() {
    const videoId = getVideoId();
    
    if (videoId && videoId !== currentVideoId) {
      console.log('[Timestamp Search] 새 동영상 감지:', videoId);
      currentVideoId = videoId;
      
      // 기존 UI 제거
      removeSearchUI();
      
      // 잠시 대기 후 UI 추가 (YouTube 페이지 로딩 대기)
      setTimeout(async () => {
        injectSearchUI();
        const transcript = await getYouTubeTranscript(videoId);
        console.log(transcript);
        //setInterval(fetchCaptions(videoId), 5000);
        //loadTranscript(videoId);
      }, 1000);
    } else if (!videoId) {
      // 동영상 페이지가 아니면 UI 제거
      removeSearchUI();
      currentVideoId = null;
      transcripts = [];
    }
  }

  function getVideoId() {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('v');
  }

  // =============================================================================
  // 2. 검색 UI 추가
  // =============================================================================

  function injectSearchUI() {
    // 이미 UI가 있으면 중복 추가 방지
    if (document.getElementById('timestamp-search-container')) {
      return;
    }

    // YouTube의 Secondary 영역 찾기 (오른쪽 사이드바)
    const secondary = document.querySelector('#secondary');
    if (!secondary) {
      console.warn('[Timestamp Search] Secondary 영역을 찾을 수 없습니다');
      return;
    }

    // 검색 UI 생성
    const container = document.createElement('div');
    container.id = 'timestamp-search-container';
    container.innerHTML = `
      <div class="timestamp-search-header">
        <h3>🔍 동영상 내용 검색</h3>
      </div>
      <div class="timestamp-search-body">
        <input 
          type="text" 
          id="timestamp-search-input" 
          placeholder="검색어를 입력하세요..."
          autocomplete="off"
        />
        <div id="timestamp-search-status" class="search-status">
          자막을 불러오는 중...
        </div>
        <div id="timestamp-search-results" class="search-results"></div>
      </div>
    `;

    // Secondary 영역 맨 위에 추가
    secondary.insertBefore(container, secondary.firstChild);

    // 이벤트 리스너 추가
    const searchInput = document.getElementById('timestamp-search-input');
    searchInput.addEventListener('input', debounce(handleSearch, 300));

    searchUI = container;
    console.log('[Timestamp Search] UI 추가 완료');
  }

  function removeSearchUI() {
    const existing = document.getElementById('timestamp-search-container');
    if (existing) {
      existing.remove();
      searchUI = null;
    }
  }

  // =============================================================================
  // 3. YouTube 자막 추출
  // =============================================================================

  // YouTube 자막 가져오기 함수

  async function getYouTubeTranscript(videoId) {
    try {
      // 1. YouTube 페이지에서 자막 URL 정보 가져오기
      const videoPageResponse = await fetch(`https://www.youtube.com/watch?v=${videoId}`);
      const videoPageHtml = await videoPageResponse.text();
      
      // 2. ytInitialPlayerResponse에서 자막 데이터 추출 (더 안전한 방법)
      const playerResponseRegex = /ytInitialPlayerResponse\s*=\s*({.+?})\s*;/;
      const match = videoPageHtml.match(playerResponseRegex);
      
      if (!match) {
        throw new Error('자막 정보를 찾을 수 없습니다');
      }
      
      const playerResponse = JSON.parse(match[1]);
      const captionTracks = playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      
      if (!captionTracks || captionTracks.length === 0) {
        throw new Error('자막이 없는 영상입니다');
      }
      
      // 3. 한국어 자막 우선, 없으면 첫 번째 자막 선택
      let trackUrl = captionTracks.find(track => track.languageCode === 'en')?.baseUrl 
                    || captionTracks[0].baseUrl;
      
      // 4. 자막 데이터 가져오기
      const transcriptResponse = await fetch(trackUrl);
      const transcriptXml = await transcriptResponse.text();
      
      // 5. XML 파싱해서 텍스트만 추출
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(transcriptXml, 'text/xml');
      const textNodes = xmlDoc.getElementsByTagName('text');
      
      let transcript = '';
      for (let node of textNodes) {
        // HTML 엔티티 디코딩
        const text = node.textContent
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'");
        transcript += text + ' ';
      }
      
      return transcript.trim();
      
    } catch (error) {
      console.error('자막 가져오기 실패:', error);
      throw error;
    }
  }

  async function fetchCaptions(videoId) {
    try {
      // setTimeout(function() {
      //   console.log("This message appears after 5 seconds");
      // }, 50000);
      const response = await chrome.runtime.sendMessage({
        type: 'FETCH_CAPTIONS', 
        videoId: videoId
      });

      if (response.success) {
        console.log('Subtitles:', response.data.subtitles);
      } else {
        console.error('Error:', response.error);
      }
    } catch (error) {
      console.error('Message sending failed:', error);
    }
    // if (response.success) {
    //   clearInterval(fetchCaptionsInterval);
    // }
  }

  async function loadTranscript(videoId) {
    updateStatus('자막을 불러오는 중...', 'loading');

    try {
      // 먼저 캐시에서 확인
      const cached = await getFromCache(videoId);
      if (cached) {
        console.log('[Timestamp Search] 캐시된 자막 사용');
        transcripts = cached;
        initializeSearch();
        updateStatus(`${transcripts.length}개의 자막 세그먼트 로드됨`, 'success');
        return;
      }

      // YouTube 페이지에서 자막 추출 시도
      const extracted = await extractTranscriptFromPage();
      
      if (extracted && extracted.length > 0) {
        console.log('[Timestamp Search] 자막 추출 성공:', extracted.length);
        transcripts = extracted;
        
        // 캐시에 저장
        await saveToCache(videoId, extracted);
        
        initializeSearch();
        updateStatus(`${transcripts.length}개의 자막 세그먼트 로드됨`, 'success');
      } else {
        console.log("[Timestamp Search] extracted: " + extracted);
        // YouTube 자막 디버깅 스크립트
        // F12 → Console에 붙여넣기

        //auto-generated captions
        // getSubtitles({
        //   videoID: videoId, 
        //   lang: 'en'
        // }).then(captions => {
        //   console.log(captions);
        // });

        console.log('=== YouTube 자막 디버깅 시작 ===');

        // 1. 비디오 ID 확인
        const urlParams = new URLSearchParams(window.location.search);
        const videoId = urlParams.get('v');
        console.log('📹 Video ID:', videoId);

        // 2. Video Element 확인
        const video = document.querySelector('video');
        console.log('🎬 Video Element:', video ? '✅ 존재' : '❌ 없음');

        if (video) {
          // 3. TextTracks 확인
          console.log('📝 TextTracks 개수:', video.textTracks?.length || 0);
          
          if (video.textTracks && video.textTracks.length > 0) {
            for (let i = 0; i < video.textTracks.length; i++) {
              const track = video.textTracks[i];
              console.log(`\n  Track ${i}:`, {
                kind: track.kind,
                label: track.label,
                language: track.language,
                mode: track.mode,
                cues: track.cues?.length || '로드 안됨'
              });
              
              // 자막 활성화 시도
              track.mode = 'hidden';
              
              // 2초 후 다시 확인
              setTimeout(() => {
                console.log(`  Track ${i} (2초 후):`, {
                  cues: track.cues?.length || '여전히 로드 안됨'
                });
                
                if (track.cues && track.cues.length > 0) {
                  console.log('  ✅ 첫 자막:', track.cues[0].text);
                }
              }, 2000);
            }
          } else {
            console.log('❌ 자막 트랙이 없습니다!');
          }
        }

        // 4. ytInitialPlayerResponse 확인 (페이지 데이터)
        console.log('\n🔍 페이지 데이터에서 자막 정보 찾기...');
        const scripts = document.querySelectorAll('script');
        let foundCaptions = false;

        for (const script of scripts) {
          const content = script.textContent || '';
          if (content.includes('ytInitialPlayerResponse')) {
            try {
              const match = content.match(/ytInitialPlayerResponse\s*=\s*({.+?});/);
              if (match) {
                const playerResponse = JSON.parse(match[1]);
                const captions = playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
                
                if (captions && captions.length > 0) {
                  console.log('✅ 페이지 데이터에 자막 있음!');
                  console.log('자막 개수:', captions.length);
                  captions.forEach((cap, i) => {
                    console.log(`  자막 ${i}:`, {
                      language: cap.languageCode,
                      name: cap.name?.simpleText,
                      url: cap.baseUrl?.substring(0, 50) + '...'
                    });
                  });
                  foundCaptions = true;
                }
                break;
              }
            } catch (e) {
              // 파싱 실패 무시
            }
          }
        }

        if (!foundCaptions) {
          console.log('❌ 페이지 데이터에도 자막 없음');
        }

        console.log('\n=== 디버깅 완료 ===');
        console.log('\n💡 결과:');
        console.log('textTracks:', video?.textTracks?.length);
        updateStatus('자막을 찾을 수 없습니다. 자막이 활성화되어 있는지 확인해주세요.', 'error');
      }
    } catch (error) {
      console.error('[Timestamp Search] 자막 로드 실패:', error);
      updateStatus('자막을 불러올 수 없습니다.', 'error');
    }
  }

  async function extractTranscriptFromPage() {
    return new Promise((resolve) => {
      // YouTube 자막 트랙 찾기
      const checkTranscript = setInterval(async () => {
        const video = document.querySelector('video');
        if (!video || !video.textTracks) {
          console.error('[Timestamp Search] !video || !video.textTracks');
          return;
        }
        //console.log("[Timestamp Search] extractTranscriptFromPage: !(!video || !video.textTracks)");
        // 어떻게 textTracks는 있는데 길이가 0이어서 아무것도 안된다
        //console.log("[Timestamp Search] video: " + video);

        //use another method:
        // Source - https://stackoverflow.com/a/74770780
        // Posted by Wim den Herder, modified by community. See post 'Timeline' for change history
        // Retrieved 2026-02-03, License - CC BY-SA 4.0

        // let subsUrl = ytInitialPlayerResponse.captions.playerCaptionsTracklistRenderer.captionTracks[0].baseUrl;
        // let subs = await (await fetch(subsUrl)).text();
        // let xml = new DOMParser().parseFromString(subs,"text/xml");
        // let textNodes = [...xml.getElementsByTagName('text')];
        // let subsText = textNodes.map(x => x.textContent).join("\n").replaceAll('&#39;',"'");
        // console.log("[Timestamp Search] subsText: " + subsText);


        // 활성화된 자막 트랙 찾기
        for (let i = 0; i < video.textTracks.length; i++) {
          //console.log("[Timestamp Search] for video.textTracks");
          const track = video.textTracks[i];
          
          // 자막 트랙 활성화 시도
          if (track.kind === 'subtitles' || track.kind === 'captions') {
            track.mode = 'hidden'; // 화면에는 표시하지 않고 데이터만 로드
            
            // cues가 로드될 때까지 대기
            if (track.cues && track.cues.length > 0) {
              clearInterval(checkTranscript);
              
              const result = [];
              for (let j = 0; j < track.cues.length; j++) {
                const cue = track.cues[j];
                result.push({
                  start: cue.startTime,
                  end: cue.endTime,
                  text: cue.text.replace(/<[^>]*>/g, '') // HTML 태그 제거
                });
              }
              
              resolve(result);
              return;
            }
          }
        }
      }, 500);

      // 10초 후 타임아웃
      setTimeout(() => {
        clearInterval(checkTranscript);
        resolve([]);
      }, 10000);
    });
  }

  // =============================================================================
  // 4. 검색 기능 (Fuse.js 사용)
  // =============================================================================

  function initializeSearch() {
    if (!window.Fuse) {
      console.error('[Timestamp Search] Fuse.js를 찾을 수 없습니다');
      return;
    }

    // Fuse.js 초기화 (퍼지 검색)
    fuse = new Fuse(transcripts, {
      keys: ['text'],
      threshold: 0.3, // 0.0 = 완전 일치, 1.0 = 모든 것 매칭
      includeScore: true,
      minMatchCharLength: 2,
      ignoreLocation: true
    });

    console.log('[Timestamp Search] 검색 엔진 초기화 완료');
  }

  function handleSearch(event) {
    const query = event.target.value.trim();
    const resultsContainer = document.getElementById('timestamp-search-results');

    if (!query) {
      resultsContainer.innerHTML = '';
      return;
    }

    if (!fuse) {
      resultsContainer.innerHTML = '<div class="search-error">검색 엔진이 초기화되지 않았습니다.</div>';
      return;
    }

    // 검색 실행
    const results = fuse.search(query);

    // 결과 표시
    displayResults(results, query);
  }

  function displayResults(results, query) {
    const resultsContainer = document.getElementById('timestamp-search-results');

    if (results.length === 0) {
      resultsContainer.innerHTML = `
        <div class="no-results">
          "${query}"에 대한 검색 결과가 없습니다.
        </div>
      `;
      return;
    }

    // 최대 20개 결과만 표시
    const limitedResults = results.slice(0, 20);

    resultsContainer.innerHTML = limitedResults.map((result, index) => {
      const item = result.item;
      const timestamp = formatTime(item.start);
      const highlighted = highlightText(item.text, query);

      return `
        <div class="result-item" data-time="${item.start}">
          <div class="result-timestamp">${timestamp}</div>
          <div class="result-text">${highlighted}</div>
        </div>
      `;
    }).join('');

    // 클릭 이벤트 추가
    resultsContainer.querySelectorAll('.result-item').forEach(item => {
      item.addEventListener('click', () => {
        const time = parseFloat(item.dataset.time);
        seekToTime(time);
      });
    });

    console.log(`[Timestamp Search] ${results.length}개 결과 표시`);
  }

  function highlightText(text, query) {
    if (!query) return text;

    // 간단한 하이라이팅 (대소문자 구분 없음)
    const regex = new RegExp(`(${escapeRegex(query)})`, 'gi');
    return text.replace(regex, '<mark>$1</mark>');
  }

  function escapeRegex(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // =============================================================================
  // 5. 동영상 제어
  // =============================================================================

  function seekToTime(time) {
    const video = document.querySelector('video');
    if (video) {
      video.currentTime = time;
      
      // 일시정지 상태면 재생
      if (video.paused) {
        video.play();
      }

      // 화면 스크롤 (동영상이 보이도록)
      video.scrollIntoView({ behavior: 'smooth', block: 'center' });

      console.log(`[Timestamp Search] ${formatTime(time)}로 이동`);
    }
  }

  // =============================================================================
  // 6. 유틸리티 함수
  // =============================================================================

  function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);

    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  function updateStatus(message, type = 'info') {
    const statusEl = document.getElementById('timestamp-search-status');
    if (statusEl) {
      statusEl.textContent = message;
      statusEl.className = `search-status status-${type}`;
    }
  }

  function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }

  // =============================================================================
  // 7. 캐시 관리 (Chrome Storage)
  // =============================================================================

  async function saveToCache(videoId, data) {
    try {
      const key = `transcript_${videoId}`;
      await chrome.storage.local.set({
        [key]: {
          data: data,
          timestamp: Date.now()
        }
      });
      console.log('[Timestamp Search] 캐시 저장 완료');
    } catch (error) {
      console.error('[Timestamp Search] 캐시 저장 실패:', error);
    }
  }

  async function getFromCache(videoId) {
    try {
      const key = `transcript_${videoId}`;
      const result = await chrome.storage.local.get(key);
      
      if (result[key]) {
        const cached = result[key];
        const age = Date.now() - cached.timestamp;
        const maxAge = 7 * 24 * 60 * 60 * 1000; // 7일

        if (age < maxAge) {
          return cached.data;
        } else {
          // 오래된 캐시 삭제
          await chrome.storage.local.remove(key);
        }
      }
    } catch (error) {
      console.error('[Timestamp Search] 캐시 읽기 실패:', error);
    }
    
    return null;
  }

  // =============================================================================
  // 8. 시작
  // =============================================================================

  // DOM이 준비되면 초기화
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
