const reader=chrome.runtime.getURL('index.html')

// Capture the entire URL after a fixed prefix. A normal query parser would
// split signed URLs on '&' and corrupt escaped local filenames.
async function installRules() {
  const redirect={type:'redirect',redirect:{regexSubstitution:reader+'?src:\\0'}}
  const main={resourceTypes:['main_frame'],requestMethods:['get']}
  const online={
    ...main,
    excludedResponseHeaders:[{header:'content-disposition',values:['*attachment*']}]
  }
  const rules=[
    {resourceTypes:['main_frame'],regexFilter:'^file:///[^?#]*\\.pdf([?].*)?$'},
    {...online,regexFilter:'^https?://.*$',responseHeaders:[
      {header:'content-type',values:['application/pdf*','application/x-pdf*']}
    ]},
    {...online,regexFilter:'^https?://[^?#]*\\.pdf([?].*)?$',responseHeaders:[
      {header:'content-type',values:['application/octet-stream*']}
    ]}
  ]
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds:[1,2,3],
    addRules:rules.map((condition,i)=>({id:i+1,priority:1,action:redirect,condition}))
  })
}
async function register() {
  try {
    await installRules()
    await chrome.action.setBadgeText({text:''})
  } catch(error) {
    console.error('SkyPDF redirect rules',error)
    await chrome.action.setBadgeText({text:'!'})
  }
}
chrome.runtime.onInstalled.addListener(register)
chrome.runtime.onStartup.addListener(async()=>{
  if((await chrome.declarativeNetRequest.getDynamicRules()).length!==3) await register()
})
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:reader}))

