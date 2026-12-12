/**
 * What the fit score knows about. Each entry is "canonical name|alias|alias…": a CV or JD that uses any of them counts as using the skill.
 * This is deliberately a plain, readable list — add a line here and the score learns it. Anything NOT listed is still picked up from the
 * job description itself ("experience in …", acronyms, repeated terms), so an unusual role is not blind; it is just less precise.
 */
const list = (s: string): string[][] => s.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split('|').map((x) => x.trim()).filter(Boolean));

/** Professional skills, tools and subjects. */
export const SKILLS = list(`
financial planning and analysis|fp&a|financial planning|fpa|fp and a
budgeting|budget planning|annual operating plan|aop|budgetary control
forecasting|financial forecasting|demand forecasting|rolling forecast
financial reporting|mis reporting|management reporting|financial statements
financial modelling|financial modeling|valuation model|dcf
p&l ownership|p&l|profit and loss|profit & loss|pnl|bottom line ownership
treasury|cash management|cash flow management|liquidity management|working capital
cost control|cost optimisation|cost optimization|cost reduction|cost management|cost saving
cost accounting|standard costing|product costing|job costing|costing and pricing
statutory audit|internal audit|audit|auditing|internal controls|ifc|sox
taxation|direct tax|indirect tax|gst|income tax|transfer pricing|tax planning
accounting|financial accounting|general ledger|book keeping|bookkeeping|accounts payable|accounts receivable
consolidation|group consolidation|financial close|month end close|period close
ifrs|ind as|gaap|us gaap|accounting standards
mergers and acquisitions|m&a|due diligence|deal structuring|acquisition integration|post merger integration
fundraising|capital raising|private equity|venture capital|debt syndication|equity raise
investor relations|investor management|analyst relations|investor communication
credit risk|credit appraisal|credit underwriting|underwriting|credit analysis|collections
risk management|enterprise risk|operational risk|market risk|risk assessment|risk mitigation
compliance|regulatory compliance|statutory compliance|regulatory affairs|rbi|sebi|irdai
corporate governance|board reporting|board presentations|company secretarial|secretarial
legal|contract management|contracts|contract negotiation|litigation|legal drafting|commercial agreements
sap|sap s/4hana|sap fico|sap hana|sap erp|s4hana
oracle|oracle erp|oracle fusion|oracle ebs
erp|erp implementation|erp systems|enterprise resource planning
tally|tally erp|quickbooks|zoho books
excel|advanced excel|ms excel|microsoft excel|vba|macros|pivot tables
power bi|powerbi|tableau|qlik|looker|data visualisation|data visualization|dashboards|dashboarding
sql|mysql|postgresql|postgres|sql server|oracle sql|t-sql
python|pandas|numpy|scikit learn|jupyter
r programming|rstudio|statistical analysis|statistics|statistical modelling
machine learning|ml|deep learning|neural networks|artificial intelligence|ai|nlp|natural language processing|computer vision|llm|generative ai
data science|data scientist|predictive modelling|predictive analytics|data mining
data analytics|data analysis|business analytics|analytics|business intelligence|bi
data engineering|etl|data pipelines|data warehouse|data warehousing|data lake|big data|hadoop|spark|kafka|airflow|dbt|snowflake|databricks|bigquery|redshift
java|spring boot|spring|j2ee|hibernate
javascript|typescript|node.js|nodejs|react|reactjs|angular|vue|vuejs|html|css|frontend development|front end development
c#|.net|dotnet|asp.net|c++|golang|go lang|rust|kotlin|swift|php|ruby|scala
mobile app development|android|ios|react native|flutter
cloud|aws|amazon web services|azure|microsoft azure|gcp|google cloud|cloud migration|cloud architecture
devops|ci/cd|ci cd|jenkins|docker|kubernetes|k8s|terraform|ansible|infrastructure as code
microservices|api|apis|rest api|restful|graphql|system design|software architecture|solution architecture|enterprise architecture
cyber security|cybersecurity|information security|infosec|network security|iso 27001|soc 2|vapt|penetration testing|siem
it infrastructure|infrastructure management|data centre|data center|network administration|it operations|itil|service management|servicenow
software testing|quality assurance|qa|test automation|selenium|manual testing|performance testing
agile|scrum|kanban|sprint planning|safe|agile delivery
project management|program management|programme management|project delivery|pmo|pmp|prince2|project planning|project governance
product management|product roadmap|product strategy|product development|go to market|go-to-market|gtm|product lifecycle
ux|ui|user experience|user interface|ux design|ui design|figma|design thinking
digital transformation|digitisation|digitization|digital strategy|automation|process automation|rpa|robotic process automation
crm|salesforce|hubspot|zoho crm|microsoft dynamics|customer relationship management
business development|new business|business acquisition|client acquisition|lead generation|prospecting|new client acquisition
sales|sales management|sales strategy|sales operations|revenue growth|revenue generation|top line|sales leadership
key account management|key accounts|account management|strategic accounts|client relationship management|client management
channel sales|channel management|distributor management|dealer network|distribution network|general trade|modern trade|trade marketing|channel partners
b2b sales|enterprise sales|institutional sales|corporate sales|solution selling|consultative selling
b2c|retail sales|direct sales|inside sales|field sales|telesales
pricing|pricing strategy|revenue management|yield management|commercial strategy
negotiation|commercial negotiation|vendor negotiation|deal negotiation|contract negotiations
marketing|marketing strategy|brand management|brand building|brand strategy|integrated marketing|marketing communications|marcom
digital marketing|performance marketing|seo|sem|google ads|social media marketing|content marketing|email marketing|marketing automation|growth marketing|growth hacking
market research|consumer insights|market analysis|competitive analysis|competitor analysis|market intelligence
public relations|corporate communications|communications strategy|media relations|crisis communication|internal communications
customer success|customer experience|cx|customer service|customer support|client servicing|customer retention|churn
supply chain|supply chain management|scm|end to end supply chain|supply chain planning|s&op|sales and operations planning
procurement|strategic sourcing|sourcing|purchasing|purchase|vendor management|supplier management|vendor development|category management|indirect procurement|direct procurement
logistics|transportation|freight|3pl|fleet management|last mile|distribution management|warehousing|warehouse management|wms|inventory management|inventory control
demand planning|supply planning|production planning|capacity planning|material planning|mrp|ppc
manufacturing|plant operations|production|shop floor|plant management|factory operations|manufacturing operations|assembly
lean|lean manufacturing|kaizen|5s|tpm|total productive maintenance|continuous improvement|process improvement|operational excellence|value stream
six sigma|lean six sigma|green belt|black belt|dmaic
quality management|quality control|qc|quality systems|iso 9001|qms|total quality management|tqm|quality assurance
maintenance|preventive maintenance|reliability|asset management|plant maintenance|engineering maintenance
health and safety|ehs|hse|ehs compliance|safety management|occupational health|environment health safety
operations|operations management|business operations|operational efficiency|operations excellence|service delivery|process design
business process|business process re-engineering|bpr|business process outsourcing|bpo|kpo|shared services|gbs
facilities management|facility management|admin|administration|real estate management|property management
construction|project execution|site management|civil engineering|structural engineering|mep|epc|contracts and billing|quantity surveying|tendering|estimation|bidding
real estate|property development|leasing|land acquisition|sales and leasing|rera
architectural design|architectural practice|interior design|landscape|urban planning|building design
human resources|hr|hr strategy|hr operations|hr business partner|hrbp|people strategy|people management|people operations
talent acquisition|recruitment|recruiting|hiring|campus hiring|lateral hiring|executive search|headhunting|sourcing candidates|talent sourcing|talent attraction
talent management|succession planning|talent development|performance management|performance appraisal|competency framework|leadership development|high potential
learning and development|l&d|training|training and development|capability building|learning
compensation and benefits|c&b|compensation|rewards|total rewards|payroll|benefits administration|salary benchmarking|esop|esops
employee relations|industrial relations|labour laws|labor laws|employee engagement|employee experience|grievance|union negotiation|labour relations|ir
organisation development|organization development|od|organisational design|organizational design|change management|culture transformation|culture building
hris|hr systems|hr technology|workday|successfactors|darwinbox|keka|peoplesoft
diversity and inclusion|d&i|dei|diversity|inclusion
strategy|corporate strategy|strategic planning|business strategy|strategic initiatives|long term planning|strategy formulation|business planning
business transformation|transformation|turnaround|restructuring|business restructuring|operating model|org restructuring
general management|business head|business management|country head|country management|regional management|managing director|business leadership
leadership|team leadership|leading teams|people leadership|team building|team management|managing teams|managing large teams|cross functional leadership
stakeholder management|stakeholder engagement|senior stakeholder|board interaction|government relations|liaison|liasoning
communication|communication skills|presentation skills|presentation|written communication|verbal communication|public speaking|storytelling
analytical|analytical skills|problem solving|critical thinking|decision making|data driven|data-driven|quantitative
innovation|new product development|npd|r&d|research and development|product innovation
customer insight|voice of customer|nps|net promoter
export|import|international business|global trade|exports|imports|customs|foreign trade|exim|trade finance|letters of credit
e-commerce|ecommerce|online retail|marketplace|amazon|flipkart|d2c|direct to consumer|quick commerce|omnichannel|omni channel
retail operations|store operations|retail management|merchandising|visual merchandising|category management|retail expansion|franchise|franchising|franchisee management
fmcg|consumer goods|consumer products|cpg|packaged goods|fast moving consumer goods
clinical|clinical research|clinical trials|clinical operations|gcp|pharmacovigilance|drug safety|regulatory submissions|medical affairs
pharma sales|medical representative|medical devices|hospital sales|healthcare delivery|hospital operations|patient care|nursing
gmp|good manufacturing practice|usfda|fda|who gmp|validation|qa qc
banking|retail banking|corporate banking|commercial banking|investment banking|private banking|wealth management|relationship management|branch banking|cash management services
asset management|portfolio management|fund management|equity research|equities|fixed income|derivatives|trading|capital markets|securities|mutual funds
insurance|life insurance|general insurance|health insurance|actuarial|claims|bancassurance|insurance distribution|policy administration
lending|loans|mortgage|home loans|vehicle finance|nbfc|microfinance|personal loans|sme lending|working capital loans
payments|digital payments|fintech|upi|payment gateway|cards|merchant acquiring
telecom|telecommunications|5g|network rollout|rf|ran|tower
power generation|power sector|renewable energy|solar|wind energy|power plant|transmission|distribution utility|oil and gas|oil & gas|upstream|downstream|refinery
mining|metals|steel|cement|chemicals|petrochemicals|fertiliser|fertilizer|agri|agriculture|agribusiness|food processing
automotive|auto components|oem|tier 1|ev|electric vehicles|aftermarket|spare parts
aviation|airline|airport operations|shipping industry|maritime|ports|port operations
hospitality|hotel operations|food and beverage|f&b|front office|revenue management|restaurant operations|cloud kitchen
education|edtech|curriculum|academic|school operations|admissions|teaching|higher education|university
media|advertising|media planning|media buying|content|publishing|broadcast|ott|film|creative direction|copywriting|journalism
consulting|management consulting|advisory|strategy consulting|client engagement|engagement management|solutioning|pre sales|presales|rfp|proposal writing|bid management
`);

/** Soft, easily-claimed skills count for less: nearly every CV says "leadership". */
export const SOFT = new Set(['leadership', 'communication', 'analytical', 'stakeholder management', 'negotiation', 'innovation', 'strategy', 'operations', 'problem solving'].map((s) => s.toLowerCase()));

/** Industries / sectors — what business the person has worked in. */
export const INDUSTRIES = list(`
banking and financial services|bfsi|banking|financial services|nbfc|lending|microfinance|housing finance
insurance|life insurance|general insurance|health insurance|reinsurance|insurtech
asset and wealth management|asset management|wealth management|mutual fund|broking|stock broking|capital markets
fintech|payments|digital payments|neobank
fmcg|consumer goods|consumer products|packaged goods|cpg|food and beverage|f&b|beverages|personal care|home care|foods
retail|retailing|e-commerce|ecommerce|omnichannel|supermarket|hypermarket|fashion retail|apparel|lifestyle
pharma|pharmaceutical|pharmaceuticals|biotech|biotechnology|life sciences|lifesciences|generics|api manufacturing
healthcare|hospital|hospitals|diagnostics|medical devices|medtech|wellness|healthtech
automotive|auto|auto components|automobile|oem|ev|electric vehicles|two wheeler|commercial vehicles|tractor
engineering|capital goods|heavy engineering|industrial equipment|machinery|electricals|electrical equipment|switchgear|epc|infrastructure
manufacturing|industrial manufacturing|discrete manufacturing|process industry|process manufacturing|fabrication
chemicals|specialty chemicals|petrochemicals|paints|coatings|fertiliser|fertilizer|agrochemicals|plastics|polymers
steel|metals|metal|aluminium|aluminum|mining|minerals|iron and steel|foundry|forging|castings
cement|building materials|ceramics|tiles|glass|paper|packaging
textiles|textile|garments|apparel manufacturing|yarn|fabric|spinning
oil and gas|oil & gas|petroleum|refining|lng|upstream|midstream|downstream|city gas
power sector|power generation|energy sector|renewable|renewables|solar|wind energy|thermal power|hydro|utilities|transmission|power distribution
construction|real estate|realty|housing|property|developer|infrastructure development|roads|highways|urban infrastructure
logistics|supply chain|transportation|freight forwarding|courier|express|warehousing|3pl|shipping industry|shipping line|ports|aviation|airlines|railways
telecom|telecommunications|telco|towers|isp|broadband
it services|information technology|software services|it consulting|system integrator|saas|software|software products|internet|technology|bpo|kpo|shared services|gcc|global capability centre|global capability center
consulting|management consulting|advisory|professional services|audit firm|big four|big 4|law firm
media and entertainment|media|advertising|broadcast|ott|publishing|gaming|entertainment|film
education|edtech|schools|higher education|university|training institute
hospitality|hotels|hotel|restaurants|qsr|tourism|travel|airlines|resorts|leisure
agriculture|agri|agribusiness|agritech|seeds|food processing|dairy|plantation|fisheries|poultry
defence|defense|aerospace|aviation manufacturing|space
government|public sector|psu|ngo|nonprofit|non profit|development sector|social sector
`);

/** Qualifications and certifications. */
export const DEGREES = list(`
mba|pgdm|pgp|post graduate diploma in management|master of business administration|executive mba|emba
chartered accountant|ca|icai|c.a.
cost accountant|cma|icwa|cost and management accountant
cfa|chartered financial analyst
cpa|certified public accountant
acca
company secretary|cs|icsi
frm|prm
llb|llm|law degree|bachelor of law|advocate
btech|bachelor of engineering|bachelor of technology|engineering degree|engineering graduate
mtech|me|master of technology|master of engineering
bcom|mcom|commerce graduate|bachelor of commerce|master of commerce
bsc|msc|bachelor of science|master of science
bca|mca|computer applications
phd|doctorate|doctoral
pmp|project management professional
six sigma|green belt|black belt|lean six sigma
shrm|cphr|sphr|gphr
cissp|cism|cisa|ceh|ccna|ccnp
aws certified|azure certified|google certified|cka|ckad
scrum master|csm|psm|safe agilist
cipd|ipma|prince2
diploma|post graduate|postgraduate|graduate|bachelor|bachelors|master|masters
`);

/** Functions of work, for judging whether two job titles are about the same kind of work. */
export const FUNCTIONS: Record<string, string[]> = {
  finance: ['finance', 'financial', 'accounts', 'accounting', 'cfo', 'controller', 'treasury', 'audit', 'tax', 'taxation', 'fp&a', 'fpa', 'investor relations', 'accountant', 'credit', 'cost', 'costing'],
  hr: ['hr', 'human resources', 'human resource', 'people', 'talent', 'recruitment', 'recruiter', 'l&d', 'learning', 'payroll', 'chro', 'c&b', 'compensation', 'hrbp', 'culture', 'organisation development', 'organization development'],
  operations: ['operations', 'operation', 'ops', 'coo', 'plant', 'manufacturing', 'production', 'factory', 'works', 'quality', 'maintenance', 'lean', 'process excellence', 'operational excellence', 'service delivery'],
  supplychain: ['supply chain', 'logistics', 'procurement', 'sourcing', 'purchase', 'purchasing', 'scm', 'warehouse', 'warehousing', 'planning', 'distribution', 'import', 'export', 'materials', 'vendor'],
  sales: ['sales', 'business development', 'bd', 'revenue', 'key account', 'account manager', 'cro', 'channel', 'commercial', 'client acquisition', 'relationship manager', 'business head'],
  marketing: ['marketing', 'brand', 'growth', 'digital', 'cmo', 'communications', 'communication', 'content', 'pr', 'public relations', 'category'],
  technology: ['it', 'technology', 'software', 'engineering', 'cto', 'cio', 'developer', 'data', 'devops', 'infosec', 'security', 'architect', 'cloud', 'qa', 'sap', 'erp', 'analytics', 'ai', 'machine learning', 'programmer', 'full stack', 'backend', 'frontend'],
  legal: ['legal', 'counsel', 'compliance', 'company secretary', 'secretarial', 'regulatory', 'governance', 'advocate', 'risk'],
  product: ['product', 'product manager', 'ux', 'design', 'designer', 'user experience'],
  strategy: ['strategy', 'strategic', 'corporate development', 'm&a', 'transformation', 'business planning', 'planning and strategy', 'consulting', 'consultant'],
  generalmgmt: ['ceo', 'managing director', 'md', 'general manager', 'gm', 'president', 'country head', 'business head', 'chief executive', 'chief operating officer', 'unit head', 'regional head', 'managing partner', 'founder', 'chairman'],
  projects: ['project', 'projects', 'program', 'programme', 'pmo', 'construction', 'site', 'civil', 'epc', 'delivery'],
  healthcare: ['clinical', 'medical', 'pharma', 'pharmacovigilance', 'regulatory affairs', 'hospital', 'nursing', 'doctor', 'healthcare'],
  admin: ['administration', 'admin', 'facilities', 'facility', 'office manager', 'secretary', 'executive assistant', 'front office'],
};

/**
 * The seniority ladder, read from a job title. Patterns are ordered from the most specific wording to the plainest, and the FIRST
 * that matches decides — so "Assistant Vice President" is 6 (not 7 for "Vice President"), "Senior Manager" is 5 (not 4 for "Manager").
 */
export const LADDER: [RegExp, number][] = [
  [/\b(assistant general manager|agm)\b/, 5],
  [/\b(deputy general manager|dgm|senior general manager|sgm)\b/, 6],
  [/\b(assistant vice president|associate vice president|avp)\b/, 6],
  [/\b(senior vice president|svp|evp|executive vice president)\b/, 8],
  [/\b(associate director)\b/, 6],
  [/\b(senior director|executive director|group director|group head|business unit head|bu head)\b/, 8],
  [/\b(chief|ceo|cfo|coo|cto|cio|chro|cmo|cxo|c suite|csuite|managing director|managing partner|founder|co founder|chairman)\b/, 9],
  [/\b(vice president|vp)\b/, 7],
  [/\b(general manager|gm|director|country head|business head|regional head|unit head|head of|head|partner)\b/, 7],
  [/\b(president)\b/, 8],
  [/\b(senior manager|sr manager|group manager|lead manager)\b/, 5],
  [/\b(assistant manager|deputy manager|senior executive|senior associate|senior analyst|senior engineer|senior consultant|senior officer|team lead|specialist)\b/, 3],
  [/\b(manager|team leader|section head|supervisor|architect|principal)\b/, 4],
  [/\b(lead|senior)\b/, 3],
  [/\b(executive|associate|analyst|officer|engineer|coordinator|consultant|developer|accountant|representative|assistant|administrator|programmer)\b/, 2],
  [/\b(trainee|intern|apprentice)\b/, 1],
];
export const LEVEL_LABEL: Record<number, string> = { 1: 'trainee level', 2: 'executive / analyst level', 3: 'senior executive / assistant manager level', 4: 'manager level', 5: 'senior manager level', 6: 'AVP / DGM level', 7: 'VP / director / GM level', 8: 'senior VP / president level', 9: 'C-suite / managing director level' };

/** Cities that are one job market (a Gurgaon candidate for a Delhi-NCR role is a local candidate). */
export const REGIONS: string[][] = [
  ['mumbai', 'bombay', 'navi mumbai', 'thane', 'mumbai metropolitan region', 'mmr', 'vashi', 'andheri', 'bkc', 'powai', 'lower parel', 'worli', 'kalyan', 'panvel', 'vasai', 'borivali'],
  ['delhi', 'new delhi', 'ncr', 'delhi ncr', 'noida', 'greater noida', 'gurgaon', 'gurugram', 'faridabad', 'ghaziabad'],
  ['bengaluru', 'bangalore', 'whitefield', 'electronic city'],
  ['hyderabad', 'secunderabad', 'cyberabad', 'hitec city'],
  ['chennai', 'madras', 'sriperumbudur'],
  ['pune', 'pimpri', 'chinchwad', 'pimpri-chinchwad', 'hinjewadi', 'chakan'],
  ['kolkata', 'calcutta', 'howrah', 'salt lake'],
  ['ahmedabad', 'gandhinagar', 'sanand'],
  ['kochi', 'cochin', 'ernakulam'],
  ['dubai', 'abu dhabi', 'sharjah', 'uae', 'united arab emirates'],
  ['singapore'], ['london', 'uk', 'united kingdom'], ['jaipur'], ['lucknow'], ['indore'], ['chandigarh', 'mohali', 'panchkula'], ['coimbatore'], ['nagpur'], ['vadodara', 'baroda'], ['surat'], ['bhubaneswar'], ['visakhapatnam', 'vizag'],
];
