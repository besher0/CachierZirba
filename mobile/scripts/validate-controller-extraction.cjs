const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const dir = path.resolve('src/controllers');
const main = path.join(dir,'useAppController.ts');
const original = fs.readFileSync(main,'utf8');
const configPath = ts.findConfigFile(process.cwd(),ts.sys.fileExists,'tsconfig.json');
const config = ts.readConfigFile(configPath,ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(config.config,ts.sys,process.cwd());
const options = {...parsed.options,noEmit:true};
function program(){return ts.createProgram(ts.sys.readDirectory(process.cwd(),['.ts','.tsx'],['node_modules','dist','.expo']).filter(x=>!x.includes('/node_modules/')),options);}
const base=program(), sf=base.getSourceFile(main), checker=base.getTypeChecker();
if(!sf)throw Error('Missing source file');
const fn=sf.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='useAppController');
if(!fn?.body)throw Error('Missing main hook');
const stmts=[...fn.body.statements];
const originalImports=sf.statements.filter(ts.isImportDeclaration).map(n=>n.getText(sf));
function bindingNames(n,out=[]){if(ts.isIdentifier(n))out.push(n);else if(ts.isObjectBindingPattern(n)||ts.isArrayBindingPattern(n))for(const e of n.elements)if(ts.isBindingElement(e))bindingNames(e.name,out);return out;}
function declNames(stmt){if(ts.isVariableStatement(stmt))return stmt.declarationList.declarations.flatMap(d=>bindingNames(d.name));if((ts.isFunctionDeclaration(stmt)||ts.isClassDeclaration(stmt)||ts.isInterfaceDeclaration(stmt)||ts.isTypeAliasDeclaration(stmt))&&stmt.name)return [stmt.name];return [];}
function idSet(body){const f=ts.createSourceFile('content.ts',body,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);const names=new Set();function visit(n){if(ts.isIdentifier(n))names.add(n.text);ts.forEachChild(n,visit);}visit(f);return names;}
function importsFor(body,imports){const ids=idSet(body);return imports.map(line=>{const f=ts.createSourceFile('import.ts',line,ts.ScriptTarget.Latest,true);const n=f.statements[0];if(!ts.isImportDeclaration(n)||!n.importClause)return line;const c=n.importClause;let pieces=[];if(c.name&&ids.has(c.name.text))pieces.push(c.name.text);const b=c.namedBindings;if(b&&ts.isNamespaceImport(b)&&ids.has(b.name.text))pieces.push(b.getText(f));if(b&&ts.isNamedImports(b)){const names=b.elements.filter(e=>ids.has(e.name.text)).map(e=>e.getText(f));if(names.length)pieces.push('{ '+names.join(', ')+' }');}return pieces.length?'import '+(c.isTypeOnly?'type ':'')+pieces.join(', ')+' from '+n.moduleSpecifier.getText(f)+';':'';}).filter(Boolean).join('\n');}
const top=sf.statements.filter(n=>!ts.isImportDeclaration(n)&&n!==fn);
const sharedNames=top.flatMap(declNames).map(n=>n.text);
const sharedBody=top.map(n=>'export '+n.getText(sf)).join('\n\n')+'\n';
const sharedPath=path.join(dir,'controllerShared.ts');
const sharedText=importsFor(sharedBody,originalImports)+'\n\n'+sharedBody;
const imports=[...originalImports,'import { '+sharedNames.join(', ')+' } from "./controllerShared";'];
const vars=new Map();const byStmt=new Map();
stmts.forEach((stmt,i)=>{for(const n of declNames(stmt)){const sym=checker.getSymbolAtLocation(n);if(sym)vars.set(sym,{name:n.text,node:n,index:i});byStmt.set(n.text,i);}});
function refs(nodes){const set=new Set();function visit(n){if(ts.isIdentifier(n)){let s=ts.isShorthandPropertyAssignment(n.parent)&&n.parent.name===n?checker.getShorthandAssignmentValueSymbol(n.parent):checker.getSymbolAtLocation(n);if(vars.has(s))set.add(s);}ts.forEachChild(n,visit);}for(const n of nodes)visit(n);return set;}
const specs=[
['useNavigationController','navItems','canSwitchStore'],
['useProductCatalogView','orderedProductIdsForStore','subtotal'],
['useSelectedStoreData','selectedStoreOrders','syncReportOrders'],
['useMergedHistory','allMergedOrderRows','isInCurrentSettlementCycle'],
['usePurchaseReports','filteredPurchaseRows','buildProductSalesSummaryRowsForOrders'],
['useSalesReportRows','buildProductSalesSummaryRowsForOrders','openExpenseDetails'],
['useSettlementDetails','openSettlementDetails','productSupplyBaseRows'],
['useInventoryReports','productSupplyBaseRows','todaySalesTotal'],
['useSettlementReports','todaySalesTotal','visibleDashboardSummaries'],
['useDashboardView','visibleDashboardSummaries','logout'],
['useSyncRecordUpdates','markSettlementSynced','refreshStoresData'],
['useResourceFetchers','refreshStoresData','updateAdminCashboxWithdrawalAmountInput'],
['useRefreshCoordinator','markResourceFresh','applyAdminDateSelection'],
['useDateFilters','applyAdminDateSelection','validateSession'],
['useSyncQueueController','syncQueue','loginUser'],
['useSessionLifecycle','loginUser','syncQueueTrigger'],
['usePosKeypad','pushPadToken','updateCashBoxInput'],
['useCartActions','addProductToCart','addTawasiSupplyFromPad'],
['useOrderActions','handlePosProductDragEnd','submitDailySettlement'],
['useSettlementActions','submitDailySettlement','resetExpenseForm'],
['useExpenseActions','resetExpenseForm','resetProductForm'],
['useProductActions','resetProductForm','updateTodaySupplyInput'],
['usePurchaseActions','updateTodaySupplyInput','resetEmployeeForm'],
['useEmployeeActions','resetEmployeeForm','updateSettlementActualInput'],
['useInventoryActions','updateSettlementActualInput','exportExpensesData'],
['useExportActions','exportExpensesData','appScreenContext']
];
const relativeType=t=>t.replace(/import\("([^"]+)"\)/g,(m,p)=>{if(p.startsWith(process.cwd()+'/src/')){let rel=path.relative(dir,p).replace(/\\/g,'/');return 'import("'+(rel.startsWith('.')?rel:'./'+rel)+'")';}return m;});
function typeText(v){return relativeType(checker.typeToString(checker.getTypeAtLocation(v.node),v.node,ts.TypeFormatFlags.NoTruncation|ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope));}
function wrap(names,indent='    '){let lines=[],line=indent;for(const name of names){if(line.length+name.length+2>104&&line!==indent){lines.push(line);line=indent;}line+=name+', ';}if(line!==indent)lines.push(line);return lines.join('\n');}
const groups=[];
for(const [name,first,next] of specs){
 const a=byStmt.get(first),b=byStmt.get(next);
 if(a===undefined||b===undefined||a>=b)throw Error('bad boundaries '+name);
 const inside=stmts.slice(a,b), used=refs(inside), outside=refs([...stmts.slice(0,a),...stmts.slice(b)]);
 const deps=[...used].filter(s=>vars.get(s).index<a).map(s=>vars.get(s));
 const forward=[...used].filter(s=>vars.get(s).index>=b).map(s=>vars.get(s).name);
 if(forward.length){console.log('SKIP_FORWARD '+name+' '+forward.join(','));continue;}
 const outputs=[...outside].filter(s=>vars.get(s).index>=a&&vars.get(s).index<b).map(s=>vars.get(s)).sort((x,y)=>x.index-y.index);
 deps.sort((x,y)=>x.index-y.index);
 const begin=inside[0].getStart(sf),end=inside[inside.length-1].getEnd();
 const content=original.slice(begin,end);
 const inputName=name[0].toUpperCase()+name.slice(1)+'Input';
 const types=deps.map(v=>'  '+v.name+': '+typeText(v)+';').join('\n');
 const body=(deps.length?'interface '+inputName+' {\n'+types+'\n}\n\n':'')+
 'export function '+name+'('+(deps.length?'input: '+inputName:'')+') {\n'+
 (deps.length?'  const {\n'+wrap(deps.map(v=>v.name))+'\n  } = input;\n\n':'')+
 '  '+content+'\n'+(outputs.length?'\n  return {\n'+wrap(outputs.map(v=>v.name))+'\n  };\n':'')+'}\n';
 const file=path.join(dir,name+'.ts'),source=importsFor(body,imports)+'\n\n'+body;
 const call=(outputs.length?'const {\n'+wrap(outputs.map(v=>v.name))+'\n  } = ':'')+name+'('+(deps.length?'{\n'+wrap(deps.map(v=>v.name))+'\n  }':'')+');';
 groups.push({name,begin,end,file,source,call,lines:content.split('\n').length});
}
function render(active){
 fs.writeFileSync(sharedPath,sharedText);
 for(const g of groups){if(active.includes(g))fs.writeFileSync(g.file,g.source);else if(fs.existsSync(g.file))fs.unlinkSync(g.file);}
 let body=fn.getText(sf);
 for(const g of [...active].reverse()){const offset=fn.getStart(sf);body=body.slice(0,g.begin-offset)+g.call+body.slice(g.end-offset);}
 const hooks=active.map(g=>'import { '+g.name+' } from "./'+g.name+'";');
 fs.writeFileSync(main,importsFor(body,[...imports,...hooks])+'\n\n'+body+'\n');
}
function diagnostics(){const p=program();return ts.getPreEmitDiagnostics(p).filter(d=>d.category===ts.DiagnosticCategory.Error);}
let active=[...groups];
for(let round=0;round<8;round++){
 render(active);
 const errors=diagnostics();
 if(!errors.length)break;
 const bad=new Set();
 const mainText=fs.readFileSync(main,'utf8').split('\n');
 for(const d of errors){
  const name=d.file?.fileName??'',msg=ts.flattenDiagnosticMessageText(d.messageText,' ');
  if(name===main&&d.start!==undefined){const line=d.file.getLineAndCharacterOfPosition(d.start).line;let near=mainText.slice(Math.max(0,line-12),line+13).join('\n');for(const g of active)if(near.includes(g.name+'('))bad.add(g);}
  else for(const g of active)if(name===g.file)bad.add(g);
  console.log('TYPE_ERROR '+path.relative(process.cwd(),name)+' '+msg.slice(0,600));
 }
 if(!bad.size)throw Error('Cannot attribute candidate diagnostics');
 for(const g of bad)console.log('SKIP_TYPE '+g.name);
 active=active.filter(g=>!bad.has(g));
 if(round===7)throw Error('Candidate failed to converge');
}
const errors=diagnostics();if(errors.length)throw Error('Final diagnostics '+errors.length);
const files=[main,sharedPath,...active.map(g=>g.file)];
console.log('EXTRACTION_RESULT '+JSON.stringify({before:original.split('\n').length,after:fs.readFileSync(main,'utf8').split('\n').length,groups:active.map(g=>({name:g.name,lines:g.lines})),files:files.map(f=>path.relative(process.cwd(),f))}));
for(const f of files){const content=fs.readFileSync(f,'utf8'),rel=path.relative(process.cwd(),f),chunks=content.match(/[\s\S]{1,4000}/gu)||[];for(let i=0;i<chunks.length;i++)console.log('EXTRACT_CHUNK '+JSON.stringify({file:rel,index:i,total:chunks.length,length:content.length,data:chunks[i]}));}
