// Website Traffic: IP country code → country name + continent.
// Names and continents come from the FIT zone list (./worldCountries.js) — that file is NOT changed here.
// India is not in that list (India shows state → city / district separately).
import { WORLD_COUNTRIES_BY_CONTINENT } from "./worldCountries.js";

// ISO code for each FIT list name
const CODE_OF = {
  "Afghanistan": "AF", "Armenia": "AM", "Azerbaijan": "AZ", "Bahrain": "BH", "Bangladesh": "BD", "Bhutan": "BT", "Brunei": "BN",
  "Cambodia": "KH", "China": "CN", "Cyprus": "CY", "Georgia": "GE", "Indonesia": "ID", "Iran": "IR", "Iraq": "IQ", "Israel": "IL",
  "Japan": "JP", "Jordan": "JO", "Kazakhstan": "KZ", "Kuwait": "KW", "Kyrgyzstan": "KG", "Laos": "LA", "Lebanon": "LB",
  "Malaysia": "MY", "Maldives": "MV", "Mongolia": "MN", "Myanmar": "MM", "Nepal": "NP", "North Korea": "KP", "Oman": "OM",
  "Pakistan": "PK", "Palestine": "PS", "Philippines": "PH", "Qatar": "QA", "Saudi Arabia": "SA", "Singapore": "SG",
  "South Korea": "KR", "Sri Lanka": "LK", "Syria": "SY", "Taiwan": "TW", "Tajikistan": "TJ", "Thailand": "TH",
  "Timor-Leste": "TL", "Turkey": "TR", "Turkmenistan": "TM", "United Arab Emirates": "AE", "Uzbekistan": "UZ", "Vietnam": "VN",
  "Yemen": "YE",
  "Albania": "AL", "Andorra": "AD", "Austria": "AT", "Belarus": "BY", "Belgium": "BE", "Bosnia and Herzegovina": "BA",
  "Bulgaria": "BG", "Croatia": "HR", "Czech Republic": "CZ", "Denmark": "DK", "Estonia": "EE", "Finland": "FI", "France": "FR",
  "Germany": "DE", "Greece": "GR", "Hungary": "HU", "Iceland": "IS", "Ireland": "IE", "Italy": "IT", "Kosovo": "XK",
  "Latvia": "LV", "Liechtenstein": "LI", "Lithuania": "LT", "Luxembourg": "LU", "Malta": "MT", "Moldova": "MD", "Monaco": "MC",
  "Montenegro": "ME", "Netherlands": "NL", "North Macedonia": "MK", "Norway": "NO", "Poland": "PL", "Portugal": "PT",
  "Romania": "RO", "Russia": "RU", "San Marino": "SM", "Serbia": "RS", "Slovakia": "SK", "Slovenia": "SI", "Spain": "ES",
  "Sweden": "SE", "Switzerland": "CH", "Ukraine": "UA", "United Kingdom": "GB", "Vatican City": "VA",
  "Algeria": "DZ", "Angola": "AO", "Benin": "BJ", "Botswana": "BW", "Burkina Faso": "BF", "Burundi": "BI", "Cameroon": "CM",
  "Cape Verde": "CV", "Central African Republic": "CF", "Chad": "TD", "Comoros": "KM", "Congo": "CG", "DR Congo": "CD",
  "Djibouti": "DJ", "Egypt": "EG", "Equatorial Guinea": "GQ", "Eritrea": "ER", "Eswatini": "SZ", "Ethiopia": "ET",
  "Gabon": "GA", "Gambia": "GM", "Ghana": "GH", "Guinea": "GN", "Guinea-Bissau": "GW", "Ivory Coast": "CI", "Kenya": "KE",
  "Lesotho": "LS", "Liberia": "LR", "Libya": "LY", "Madagascar": "MG", "Malawi": "MW", "Mali": "ML", "Mauritania": "MR",
  "Mauritius": "MU", "Morocco": "MA", "Mozambique": "MZ", "Namibia": "NA", "Niger": "NE", "Nigeria": "NG", "Rwanda": "RW",
  "Sao Tome and Principe": "ST", "Senegal": "SN", "Seychelles": "SC", "Sierra Leone": "SL", "Somalia": "SO",
  "South Africa": "ZA", "South Sudan": "SS", "Sudan": "SD", "Tanzania": "TZ", "Togo": "TG", "Tunisia": "TN", "Uganda": "UG",
  "Zambia": "ZM", "Zimbabwe": "ZW",
  "Antigua and Barbuda": "AG", "Bahamas": "BS", "Barbados": "BB", "Belize": "BZ", "Canada": "CA", "Costa Rica": "CR",
  "Cuba": "CU", "Dominica": "DM", "Dominican Republic": "DO", "El Salvador": "SV", "Grenada": "GD", "Guatemala": "GT",
  "Haiti": "HT", "Honduras": "HN", "Jamaica": "JM", "Mexico": "MX", "Nicaragua": "NI", "Panama": "PA",
  "Saint Kitts and Nevis": "KN", "Saint Lucia": "LC", "Saint Vincent and the Grenadines": "VC", "Trinidad and Tobago": "TT",
  "United States": "US",
  "Argentina": "AR", "Bolivia": "BO", "Brazil": "BR", "Chile": "CL", "Colombia": "CO", "Ecuador": "EC", "Guyana": "GY",
  "Paraguay": "PY", "Peru": "PE", "Suriname": "SR", "Uruguay": "UY", "Venezuela": "VE",
  "Australia": "AU", "Fiji": "FJ", "Kiribati": "KI", "Marshall Islands": "MH", "Micronesia": "FM", "Nauru": "NR",
  "New Zealand": "NZ", "Palau": "PW", "Papua New Guinea": "PG", "Samoa": "WS", "Solomon Islands": "SB", "Tonga": "TO",
  "Tuvalu": "TV", "Vanuatu": "VU",
};

// Places that are not in the FIT list (territories) → name + continent
const EXTRA = {
  HK: ["Hong Kong", "Asia"], MO: ["Macau", "Asia"],
  PR: ["Puerto Rico", "North America"], GU: ["Guam", "Oceania"], RE: ["Reunion", "Africa"],
  GI: ["Gibraltar", "Europe"], IM: ["Isle of Man", "Europe"], JE: ["Jersey", "Europe"], GG: ["Guernsey", "Europe"],
  FO: ["Faroe Islands", "Europe"], GL: ["Greenland", "North America"], BM: ["Bermuda", "North America"],
  KY: ["Cayman Islands", "North America"], AW: ["Aruba", "North America"], CW: ["Curacao", "North America"],
  VI: ["U.S. Virgin Islands", "North America"], VG: ["British Virgin Islands", "North America"],
  NC: ["New Caledonia", "Oceania"], PF: ["French Polynesia", "Oceania"], GF: ["French Guiana", "South America"],
  GP: ["Guadeloupe", "North America"], MQ: ["Martinique", "North America"], YT: ["Mayotte", "Africa"],
  IN: ["India", "Asia"],
};

export const COUNTRY_BY_CODE = {}; // "US" → { name: "United States", continent: "North America" }
Object.entries(WORLD_COUNTRIES_BY_CONTINENT).forEach(([continent, names]) => {
  names.forEach((name) => { const code = CODE_OF[name]; if (code) COUNTRY_BY_CODE[code] = { name, continent }; });
});
Object.entries(EXTRA).forEach(([code, [name, continent]]) => { if (!COUNTRY_BY_CODE[code]) COUNTRY_BY_CODE[code] = { name, continent }; });

export const CONTINENTS = Object.keys(WORLD_COUNTRIES_BY_CONTINENT);
export const OTHER_CONTINENT = "Other places";
export const continentCodes = (continent) => Object.keys(COUNTRY_BY_CODE).filter((c) => c !== "IN" && COUNTRY_BY_CODE[c].continent === continent);