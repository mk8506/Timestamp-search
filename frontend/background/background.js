chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'FETCH_CAPTIONS') {
    const url = `http://localhost:3001/api/captions?videoId=${message.videoId}`;
    
    fetch(url)
      .then(response => response.json())
      .then(data => sendResponse({success: true, data}))
      .catch(error => sendResponse({success: false, error: error.message}));
    
    return true;
  }
});