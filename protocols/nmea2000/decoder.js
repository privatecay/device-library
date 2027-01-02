// NMEA 2000 captures. The analyzer does the work; it leaves out serial numbers and
// unique identity numbers.

import { analyzeCapture } from "../../scripts/analyze-capture.js";

export const decodeCapture = path => analyzeCapture(path);
