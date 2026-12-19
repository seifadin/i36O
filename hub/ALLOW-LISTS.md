# Allow-list entries

Every entry the guards allow, one per line as `[file, list, scope, key, allowed]`: written by
`npm run allow-lists` in hub/ (scripts/list-allow-lists.js) from the tests' own run, never by hand.
A new line is an exception, which only the maintainer decides (ARCHITECTURE.md §7, The hooks in
detail; docs/CONTRIBUTING.md, Commits).

```text
["hub/test/components.test.js","HELPER_STATES","page-chrome.js","toolbar-dense",true]
["hub/test/components.test.js","HELPER_STATES","page-chrome.js","toolbar-densest",true]
["hub/test/icons.test.js","DISTINCT","","available / online",true]
["hub/test/icons.test.js","DISTINCT","","offline / unavailable",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/cse.src.html","1.5rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/cse.src.html","14rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/day.src.html","11rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/day.src.html","12rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","0.7rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","0.9rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","0px",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","1.25rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","1.5rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","1.6rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","1.85rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","1px",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","1rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","2rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","3.5rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/page-chrome.css","3rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/quran.src.html","48rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","1.5rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","14rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","15rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","2.4rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","2.8rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","20rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","22rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","26rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","2rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","3.4rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","3.6rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","5.5rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED","src/reader.src.html","8rem",true]
["hub/test/no-hardcoded.test.js","ALLOWED_CLASSES","","-left-[9999px]",true]
["hub/test/no-hardcoded.test.js","ALLOWED_CLASSES","","-top-[9999px]",true]
["hub/test/no-hardcoded.test.js","ALLOWED_CLASSES","","h-[1.33em]",true]
["hub/test/no-hardcoded.test.js","ALLOWED_CLASSES","","w-[1.33em]",true]
```
