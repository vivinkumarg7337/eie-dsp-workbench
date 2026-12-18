const {chromium}=require(process.env.EIE_PLAYWRIGHT_MODULE||'playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.EIE_CHROME,args:['--no-sandbox']});
 try {
  const url=process.env.EIE_TEST_URL;
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  const visit=async(p,base)=>{await p.goto(base);await p.getByText('Workspace layout',{exact:true}).click()};
  const experiments=p=>p.locator('.tabbar').getByRole('button',{name:'Experiments',exact:true}).click();
  const run=async(p,expected)=>{await p.getByRole('button',{name:'Run analysis script'}).click();await p.waitForFunction(expected=>document.querySelector('.scriptResult').textContent===expected,expected)};
  await visit(page,url);await page.getByLabel('Inspector dock').selectOption('left');await page.getByText('Spectrum first',{exact:true}).click();await page.getByText('Save layout',{exact:true}).click();await page.reload();
  await page.locator('.workspace.dock-left.spectrumFirst').waitFor();
  const bounds=await Promise.all(['.inspector','.instruments'].map(s=>page.locator(s).boundingBox()));assert(bounds[0].x<bounds[1].x);
  await experiments(page);await run(page,'[1.3333333333333333]');await page.getByLabel('Project title').fill('Portable example');await page.getByLabel('Analysis script').fill('offset 4\nmean');await run(page,'[4]');
  const download=page.waitForEvent('download');await page.getByText('Export project',{exact:true}).click();const saved=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
  assert.equal(saved.version,2);assert.deepEqual(saved.layout,{dock:'left',spectrumFirst:true});assert.deepEqual(saved.samples,[-1,0,1]);
  const fresh=await browser.newPage();await visit(fresh,process.env.EIE_PORTABLE_URL||url);assert.equal(await fresh.getByLabel('Inspector dock').inputValue(),'right');await experiments(fresh);
  const upload=async obj=>fresh.getByLabel('Open project').setInputFiles({name:'project.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(obj))});
  await upload(saved);await fresh.getByText('Opened Portable example',{exact:true}).waitFor();await run(fresh,'[4]');await fresh.locator('.tabbar').getByRole('button',{name:'Workspace',exact:true}).click();await fresh.locator('.workspace.dock-left.spectrumFirst').waitFor();await experiments(fresh);
  await upload({format:saved.format,version:1,name:'Old project',settings:{cutoff:40}});await fresh.getByText('Opened Old project').waitFor();await run(fresh,'[1.3333333333333333]');
  await upload({id:3,project:'Lab',name:'Old revision',version:9,settings:{fs:4000},provenance:{}});await fresh.getByText('Opened Old revision').waitFor();
  for(const invalid of [{...saved,version:99},{...saved,settings:{cutoff:-1}}]){await upload(invalid);await fresh.getByText(/Unsupported format/).waitFor();assert.equal(await fresh.getByLabel('Project title').inputValue(),'Old revision')}
  await fresh.getByLabel('Analysis script').fill('unexpected');await fresh.getByText('Run analysis script').click();await fresh.getByText(/Line 1: unknown operation/).waitFor();
  await fresh.getByText('Use live raw window').click();await fresh.getByLabel('Analysis script').fill('rms');await fresh.getByText('Run analysis script').click();await fresh.waitForFunction(()=>Number(JSON.parse(document.querySelector('.scriptResult').textContent||'[0]')[0])>0);
  console.log('PASS saved docking, clean profile import, script replay, legacy migrations, rejected imports and live analysis');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
