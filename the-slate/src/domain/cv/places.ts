import { CITIES } from '../nl/common';

/**
 * Places, for reading where a candidate is based. Rules only, no network: a list of cities (India first, then the cities executive
 * search meets most), Indian states and union territories, countries, and the states of the US, Canada and Australia. A location is only
 * ever taken from a short, label-like piece of text — never from a sentence — and a CV that names no place gives none.
 */
const EXTRA_CITIES = ['Greater Noida', 'Ghaziabad', 'Secunderabad', 'Mysuru', 'Mysore', 'Mangaluru', 'Mangalore', 'Thiruvananthapuram', 'Trivandrum', 'Bhopal', 'Patna', 'Ranchi', 'Guwahati', 'Dehradun', 'Ludhiana', 'Amritsar',
  'Kanpur', 'Rajkot', 'Aurangabad', 'Gandhinagar', 'Vijayawada', 'Madurai', 'Jamshedpur', 'Raipur', 'Goa', 'Panaji', 'Pimpri-Chinchwad', 'Abu Dhabi', 'Sharjah', 'Doha', 'Riyadh', 'Jeddah', 'Muscat', 'Kuwait City', 'Manama',
  'New York', 'San Francisco', 'San Jose', 'Toronto', 'Sydney', 'Melbourne', 'Hong Kong', 'Kuala Lumpur', 'Dhaka', 'Kathmandu', 'Colombo', 'Frankfurt', 'Amsterdam', 'Paris', 'Berlin', 'Dublin', 'Tokyo', 'Shanghai',
  // more Indian cities and industrial towns
  'Kochi', 'Cochin', 'Kozhikode', 'Calicut', 'Thrissur', 'Kollam', 'Hubli', 'Hubballi', 'Belagavi', 'Belgaum', 'Davangere', 'Tumakuru', 'Hosur', 'Salem', 'Tiruchirappalli', 'Trichy', 'Tirunelveli', 'Erode', 'Tiruppur', 'Vellore', 'Puducherry', 'Pondicherry',
  'Guntur', 'Nellore', 'Tirupati', 'Warangal', 'Karimnagar', 'Visakhapatnam', 'Vizag', 'Rajahmundry', 'Kakinada', 'Cuttack', 'Rourkela', 'Sambalpur', 'Kharagpur', 'Durgapur', 'Asansol', 'Siliguri', 'Howrah', 'Jabalpur', 'Gwalior', 'Ujjain', 'Pithampur',
  'Udaipur', 'Jodhpur', 'Ajmer', 'Kota', 'Bikaner', 'Alwar', 'Bhiwadi', 'Neemrana', 'Agra', 'Varanasi', 'Allahabad', 'Prayagraj', 'Meerut', 'Bareilly', 'Aligarh', 'Moradabad', 'Gorakhpur', 'Haridwar', 'Roorkee', 'Rudrapur', 'Mohali', 'Panchkula', 'Zirakpur', 'Baddi',
  'Jalandhar', 'Patiala', 'Bhilai', 'Bilaspur', 'Dhanbad', 'Bokaro', 'Kalyan', 'Vasai', 'Virar', 'Mira Road', 'Kolhapur', 'Solapur', 'Sangli', 'Satara', 'Chakan', 'Talegaon', 'Ranjangaon', 'Navsari', 'Bharuch', 'Ankleshwar', 'Vapi', 'Jamnagar', 'Bhavnagar', 'Sanand', 'Dahej', 'Halol',
  'Manesar', 'Sriperumbudur', 'Oragadam', 'Hosur', 'Shimla', 'Jammu', 'Srinagar', 'Imphal', 'Shillong', 'Agartala', 'Gangtok', 'Itanagar', 'Dibrugarh', 'Silvassa', 'Daman', 'Margao', 'Vasco da Gama',
  // cities executive search meets abroad
  'Los Angeles', 'Chicago', 'Houston', 'Dallas', 'Austin', 'Seattle', 'Boston', 'Atlanta', 'Washington', 'Cincinnati', 'Columbus', 'Cleveland', 'Detroit', 'Denver', 'Phoenix', 'Miami', 'Philadelphia', 'Charlotte', 'Minneapolis', 'Pittsburgh',
  'Vancouver', 'Montreal', 'Ottawa', 'Calgary', 'Brisbane', 'Perth', 'Auckland', 'Wellington', 'Manchester', 'Birmingham', 'Edinburgh', 'Glasgow', 'Leeds', 'Zurich', 'Geneva', 'Munich', 'Hamburg', 'Stuttgart', 'Madrid', 'Barcelona', 'Milan', 'Rome', 'Vienna', 'Brussels', 'Stockholm', 'Oslo', 'Copenhagen', 'Helsinki', 'Warsaw', 'Prague', 'Budapest', 'Istanbul', 'Moscow',
  'Beijing', 'Shenzhen', 'Guangzhou', 'Seoul', 'Osaka', 'Taipei', 'Bangkok', 'Jakarta', 'Manila', 'Hanoi', 'Ho Chi Minh City', 'Cairo', 'Nairobi', 'Lagos', 'Johannesburg', 'Cape Town', 'Casablanca', 'Tel Aviv', 'Tehran', 'Karachi', 'Lahore', 'Islamabad', 'Muscat', 'Al Khobar', 'Dammam', 'Ras Al Khaimah', 'Ajman', 'Fujairah', 'Bahrain', 'Kuwait'];
export const ALL_CITIES = [...new Set([...CITIES.filter((c) => c !== 'Remote'), ...EXTRA_CITIES])];
/** Cities outside India and the Gulf, where the country or state matters ("Columbus, Ohio"), so it is kept when the CV writes it. */
const FOREIGN = new Set(['New York', 'San Francisco', 'San Jose', 'Toronto', 'Sydney', 'Melbourne', 'Frankfurt', 'Amsterdam', 'Paris', 'Berlin', 'Dublin', 'Tokyo', 'Shanghai', 'Los Angeles', 'Chicago', 'Houston', 'Dallas', 'Austin', 'Seattle', 'Boston', 'Atlanta', 'Washington', 'Cincinnati', 'Columbus', 'Cleveland', 'Detroit', 'Denver', 'Phoenix', 'Miami', 'Philadelphia', 'Charlotte', 'Minneapolis', 'Pittsburgh', 'Vancouver', 'Montreal', 'Ottawa', 'Calgary', 'Brisbane', 'Perth', 'Auckland', 'Wellington', 'Manchester', 'Birmingham', 'Edinburgh', 'Glasgow', 'Leeds', 'Zurich', 'Geneva', 'Munich', 'Hamburg', 'Stuttgart', 'Madrid', 'Barcelona', 'Milan', 'Rome', 'Vienna', 'Brussels', 'Stockholm', 'Oslo', 'Copenhagen', 'Helsinki', 'Warsaw', 'Prague', 'Budapest', 'Istanbul', 'Moscow', 'Beijing', 'Shenzhen', 'Guangzhou', 'Seoul', 'Osaka', 'Taipei', 'Bangkok', 'Jakarta', 'Manila', 'Hanoi', 'Ho Chi Minh City', 'Cairo', 'Nairobi', 'Lagos', 'Johannesburg', 'Cape Town', 'Casablanca', 'Tel Aviv', 'Tehran', 'Karachi', 'Lahore', 'Islamabad']);
const CITY_ALIAS: Record<string, string> = { bangalore: 'Bengaluru', gurgaon: 'Gurugram', mysore: 'Mysuru', mangalore: 'Mangaluru', trivandrum: 'Thiruvananthapuram', cochin: 'Kochi', calicut: 'Kozhikode', vizag: 'Visakhapatnam', pondicherry: 'Puducherry', belgaum: 'Belagavi', hubli: 'Hubballi', allahabad: 'Prayagraj', trichy: 'Tiruchirappalli', bombay: 'Mumbai', madras: 'Chennai', calcutta: 'Kolkata' };
const CITY_RE = new RegExp(`(?:^|[^A-Za-z])(${[...ALL_CITIES, 'Bombay', 'Madras', 'Calcutta'].sort((a, b) => b.length - a.length).map((c) => c.replace(/[-\s]/g, '[-\\s]+')).join('|')})(?![A-Za-z])`, 'gi');
/** City names found in a piece of text, canonical spelling, in order. */
export function citiesIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CITY_RE)) {
    const raw = m[1].replace(/[-\s]+/g, ' ').toLowerCase(); const hit = [...ALL_CITIES, 'Bombay', 'Madras', 'Calcutta'].find((c) => c.replace(/[-\s]+/g, ' ').toLowerCase() === raw); if (!hit) continue;
    const name = CITY_ALIAS[hit.toLowerCase()] ?? hit; if (!out.includes(name)) out.push(name);
  }
  return out.filter((c) => !(c === 'Mumbai' && out.includes('Navi Mumbai')) && !(c === 'Delhi' && out.includes('New Delhi')));
}

export const INDIAN_STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Orissa', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi NCR', 'NCR', 'Delhi', 'Jammu and Kashmir', 'Jammu & Kashmir', 'Chandigarh', 'Puducherry', 'Ladakh'];
export const US_STATES = ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'];
const OTHER_REGIONS = ['Ontario', 'Quebec', 'British Columbia', 'Alberta', 'New South Wales', 'Victoria', 'Queensland', 'England', 'Scotland', 'Wales', 'Northern Ireland', 'Bavaria', 'Dubai', 'Abu Dhabi', 'Sharjah'];
export const COUNTRIES = ['India', 'USA', 'U.S.A.', 'US', 'U.S.', 'United States', 'United States of America', 'UK', 'U.K.', 'United Kingdom', 'UAE', 'U.A.E.', 'United Arab Emirates', 'Singapore', 'Qatar', 'Oman', 'Kuwait', 'Bahrain', 'Saudi Arabia', 'KSA', 'Canada', 'Australia', 'New Zealand', 'Germany', 'France', 'Netherlands', 'Switzerland', 'Ireland', 'Italy', 'Spain', 'Sweden', 'Norway', 'Denmark', 'Finland', 'Belgium', 'Austria', 'Poland', 'Japan', 'China', 'Hong Kong', 'South Korea', 'Malaysia', 'Indonesia', 'Thailand', 'Philippines', 'Vietnam', 'Bangladesh', 'Sri Lanka', 'Nepal', 'Pakistan', 'Egypt', 'Kenya', 'Nigeria', 'South Africa', 'Mexico', 'Brazil', 'Turkey', 'Russia', 'Israel'];
const REGION_SET = new Set([...INDIAN_STATES, ...US_STATES, ...OTHER_REGIONS, ...COUNTRIES].map((s) => s.toLowerCase().replace(/\./g, '')));
const isRegion = (s: string) => REGION_SET.has(s.trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, ' '));
const STATE_ABBR = /^(?:A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])$/;

/** Words around a place that are not part of it: "in Chennai", "based at Pune", "Location: Pune", a pin code, a trailing "(Remote)". */
function stripPlace(s: string): string {
  return s.trim().replace(/^(?:currently\s+)?(?:based\s+(?:in|at|out\s+of)|located\s+(?:in|at)|residing\s+(?:in|at)|working\s+(?:in|at|from)|in|at|from|near)\s+/i, '').replace(/^(?:current\s+|present\s+)?(?:location|city|place|address|residence)\s*[:\-–]\s*/i, '')
    .replace(/\s*[-–:,]?\s*\b\d{6}\b\s*$/, '').replace(/\s*\((?:remote|hybrid|on-?site|wfh)\)\s*$/i, '').replace(/^[\s,;:.|\-–—]+|[\s,;:.|\-–—]+$/g, '').replace(/\s+/g, ' ');
}
export interface Place { value: string; /** 0–1: how sure that the whole piece of text is a place */ score: number; kind: 'city' | 'cityRegion' | 'region' }
/**
 * Is this WHOLE short piece of text a place? "Pune", "Mumbai, Maharashtra", "Pune, India", "Cincinnati, Ohio, United States", "Chennai: 603103".
 * A company that merely ends in a country ("Valeo India") or a sentence is not a place. A list of several cities ("Mumbai / Pune / Hyderabad")
 * is a preference, not where someone is, so it is not a place either.
 */
export function placeOf(raw: string): Place | null {
  const s = stripPlace(raw); if (!s || s.length > 60 || /[@]|https?:|www\./i.test(s) || /\d/.test(s.replace(/\b[A-Z]{2}\b/, ''))) return null;
  if (/\b(?:ltd|limited|pvt|private|inc|llc|llp|corp|company|technologies|solutions|services|systems|industries|bank|group)\b/i.test(s)) return null;
  const parts = s.split(/\s*,\s*/).filter(Boolean); if (parts.length === 0 || parts.length > 4) return null;
  if (/[\/]|\s(?:or|and)\s/i.test(s) && citiesIn(s).length >= 2) return null; // a list of preferred cities
  const first = parts[0]; const firstCities = citiesIn(first);
  const cityIsFirst = firstCities.length === 1 && first.replace(/[-\s]+/g, ' ').toLowerCase().includes(firstCities[0].toLowerCase().replace(/[-\s]+/g, ' ')) || (firstCities.length === 1 && first.split(/\s+/).length <= 3);
  const restOk = parts.slice(1).every((p) => isRegion(p) || (STATE_ABBR.test(p.trim()) && parts.length >= 2) || citiesIn(p).length > 0);
  if (cityIsFirst && restOk) return { value: FOREIGN.has(firstCities[0]) && parts.length > 1 ? parts.join(', ') : firstCities[0], score: parts.length > 1 ? 0.98 : 0.92, kind: parts.length > 1 ? 'cityRegion' : 'city' };
  // a city we do not know: "City, Region" or "City, Region, Country" where the last part is a region or a country
  if (parts.length >= 2 && /^\p{Lu}[\p{L}.'’ -]{1,28}$/u.test(first) && !isRegion(first) && parts.slice(1).every((p) => isRegion(p) || STATE_ABBR.test(p.trim())) && (isRegion(parts[parts.length - 1]) || STATE_ABBR.test(parts[parts.length - 1].trim())) && first.split(/\s+/).length <= 3)
    return { value: parts.join(', '), score: 0.9, kind: 'cityRegion' };
  if (parts.length >= 1 && parts.length <= 2 && parts.every((p) => isRegion(p))) return { value: parts.join(', '), score: 0.45, kind: 'region' };
  return null;
}
/** The city (or "City, Region") a text names — only when the text is, as a whole, a place. */
export const locationOnly = (raw: string): string | null => { const p = placeOf(raw); return p && p.kind !== 'region' ? p.value : null; };
