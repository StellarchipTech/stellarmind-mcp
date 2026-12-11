// Generated from DataPro Desktop 4.3.2's bundle and saved demo sheets; see scripts/desktop-batch3-e2e.mjs.
/* eslint-disable */
export interface ChartRole { required: boolean; multiple: boolean; style: "string" | "plain" | "plain_agg" | "formula" | "agg" | "agg_bracket"; aggregation?: string; meaning?: string }
export interface ChartEntry { key: string; title: string; sheetType: number; roles: Record<string, ChartRole>; fixed: Record<string, unknown>; yAxisMirror: boolean; confidence: string; notes?: string; menu?: string; status?: string }
export const CHART_CATALOG: ChartEntry[] = [
 {
  "key": "scatter",
  "title": "Scatter",
  "sheetType": 104,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "formula",
    "meaning": "X column(s); items {value,label,aliasName} or formula items {id,formula,aggregation:'None',value,label,aliasName,formulaInfo}"
   },
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "formula",
    "meaning": "Y column(s) (authoritative Y list; legacy 'YAxis' mirrors first Y and split panel emits YAxis:[]). Several Y => SeriesSplit ['(Y-Selections)']"
   },
   "LineChartOutput": {
    "required": false,
    "multiple": true,
    "style": "formula",
    "meaning": "Second Y axis columns (same item format)"
   },
   "realSeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "'Series' split (connect/group series) - separate from colour split for scatter"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split (column names, strings). Special token '(Y-Selections)'/'(X-Selections)' colors by axis column."
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol (marker shape) split, column names"
   },
   "SizeSplit": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Size-by column (bubble), single column name"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split (trellis rows), column names"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split (trellis columns), column names"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix/page split, column names"
   }
  },
  "fixed": {},
  "yAxisMirror": true,
  "confidence": "high",
  "notes": "Roles from ScatterSplitSettings/ScatterXYSettings (bundle @8270000-8320000, emits XAxis,yAxisArr,LineChartOutput,SeriesSplit,RowSplit,ColumnSplit,MatrixSplit,SizeSplit,SymbolSplit,realSeriesSplit). Split DSL (SplitEnum @24887185): scatter Color->SeriesSplit, Series->realSeriesSplit, RequiredKepMap scatter=[XAxis,YAxis]. Formula-style chart (list l() @4211247): items may carry id/formula/aggregatio…",
  "menu": "Graph > Scatter Plots > Scatter"
 },
 {
  "key": "scattermatrix",
  "title": "Scatter Matrix",
  "sheetType": 210,
  "roles": {
   "Response": {
    "required": true,
    "multiple": true,
    "style": "string",
    "meaning": "Y-axis columns, plain strings (one matrix row per column)"
   },
   "Levels": {
    "required": true,
    "multiple": true,
    "style": "string",
    "meaning": "X-axis columns, plain strings (one matrix column per column)"
   },
   "RemoveEmptyCategory": {
    "required": false,
    "multiple": false,
    "style": "plain",
    "meaning": "boolean, default false"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split (column names, strings). Special token '(Y-Selections)'/'(X-Selections)' colors by axis column."
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol (marker shape) split, column names"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split (trellis rows), column names"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split (trellis columns), column names"
   }
  },
  "fixed": {
   "RemoveEmptyCategory": false
  },
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "Sheet type 210 lives in staticType (statistics map) although it is in the Graph menu; content serializer Rt keeps zoomInObj for it. Component 'Scatter-Matrix' @5774632, getScatterChartData @~5809000 renders Response x Levels grid (getRenderList). User must click Run after editing axes (manual). ScatterMatrixSplitSettings @5736794 msg 'Please Select'. Split DSL: scatter_matrix XAxis->Levels, YAxis-…",
  "menu": "Graph > Scatter Plots > Scatter Matrix"
 },
 {
  "key": "xxy",
  "title": "XX-Y Plot (Scatter Multi-Axis)",
  "sheetType": 135,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "formula",
    "meaning": "Primary X column(s) (formula items as scatter)"
   },
   "SecondXAxis": {
    "required": true,
    "multiple": true,
    "style": "formula",
    "meaning": "Second X axis column(s)"
   },
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "formula",
    "meaning": "Y column(s)"
   },
   "realSeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series split"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split (column names, strings). Special token '(Y-Selections)'/'(X-Selections)' colors by axis column."
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol (marker shape) split, column names"
   },
   "SizeSplit": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Size-by column (bubble), single column name"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split (trellis rows), column names"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split (trellis columns), column names"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix/page split, column names"
   }
  },
  "fixed": {},
  "yAxisMirror": true,
  "confidence": "medium",
  "notes": "XXYPlotTable @8523258; split XY settings @8489393 emit {XAxis,yAxisArr,YAxis:[],SecondXAxis}. Data call @8586000: valueColumns = XAxis ∪ SecondXAxis ∪ yAxisArr ∪ sizeBy through et.fr (formula mode). Manual: selecting XAxis+Second XAxis auto-puts '(X-Selections)' into Color split (SeriesSplit). No demo-workbook example found; content built from code. Payload built by shared helper et.fr / function …",
  "menu": "Graph > Scatter Plots > Scatter Multi-Axis > XX-Y Plot"
 },
 {
  "key": "xyy",
  "title": "X-YY Plot (Scatter Multi-Axis)",
  "sheetType": 138,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "formula",
    "meaning": "X column(s)"
   },
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "formula",
    "meaning": "Primary Y column(s)"
   },
   "LineChartOutput": {
    "required": true,
    "multiple": true,
    "style": "formula",
    "meaning": "Second Y axis column(s)"
   },
   "realSeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series split"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split (column names, strings). Special token '(Y-Selections)'/'(X-Selections)' colors by axis column."
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol (marker shape) split, column names"
   },
   "SizeSplit": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Size-by column (bubble), single column name"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split (trellis rows), column names"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split (trellis columns), column names"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix/page split, column names"
   }
  },
  "fixed": {},
  "yAxisMirror": true,
  "confidence": "medium",
  "notes": "XYYPlotTable @8700780; XY settings @8667041 emit {XAxis,yAxisArr,YAxis:[],LineChartOutput}. Manual: YAxis+Second YAxis auto-select '(Y-Selections)' for Color split. No demo example; built from code. Same payload helper as scatter.",
  "menu": "Graph > Scatter Plots > Scatter Multi-Axis > X-YY Plot"
 },
 {
  "key": "line",
  "title": "Line Chart",
  "sheetType": 102,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "X axis column items {value,label,aliasName}; no aggregation allowed ('Please select XAxis without aggregation'); multiple = nested category axis"
   },
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "agg_bracket",
    "aggregation": "Median",
    "meaning": "1st Y axis items with aggregation {value,label,id:'Agg([col])',formula,aggregation}; >1 Y requires '(Y-Selections)' in a split"
   },
   "LineChartOutput": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "2nd (right) Y axis items, same shape as yAxisArr"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split column names (may include '(Y-Selections)')"
   },
   "LineSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Line split column names (separate lines without color)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split (page/cell grouping) column names; may include \"(Y-Selections)\""
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split column names (strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split column names (strings)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "Response {dataMappingId, lines:[{key, aggregationView:{dataId,columns}, noAggregationView:{dataId,columns,groupId}}]}. xcolumns/yselections are formula strings built by t3()/Bh(): aggregated '<Agg>([col])', plain column '[col]' (bracket form assumed). Validation: 'Please select XAxis', 'Please select YAxis', multi-Y needs '(Y-Selections)' in Matrix/Row/Column/Line/Color split. Component LineChartN…",
  "menu": "Graph > Line Plots > Line Chart"
 },
 {
  "key": "wideLine",
  "title": "Line Chart (Wide Data)",
  "sheetType": 133,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "'Data Columns': >=2 numeric (non-time) columns, items {value,label,aliasName}; each column becomes an x position"
   },
   "LineSplit": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "Columns identifying each line (category-capable), items or names"
   },
   "Aggregation": {
    "required": true,
    "multiple": false,
    "style": "string",
    "meaning": "['Mean'] etc.; aggregation of Data Columns per line"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split; must be a subset of LineSplit when LineSplit/Aggregation used"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split (page/cell grouping) column names; may include \"(Y-Selections)\""
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split column names (strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split column names (strings)"
   }
  },
  "fixed": {
   "Aggregation": [
    "Mean"
   ]
  },
  "yAxisMirror": false,
  "confidence": "medium",
  "notes": "No workbook example; built from WideLine checkSplitAndErrorTip ('Please select at least two Data Columns', 'The Data Columns should be number', 'Please select Aggregation', '(..) must be included in the Line Split') and getLineData(). aggregation key only sent when Aggregation non-empty. lineSplits = Row+Col+Matrix + (LineSplit values, or SeriesSplit if no LineSplit). multiFilters: multiFilters is…",
  "menu": "Graph > Line Plots > Line Chart (Wide Data)"
 },
 {
  "key": "areaChart",
  "title": "Area Chart",
  "sheetType": 129,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "X axis items, no aggregation"
   },
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "agg",
    "aggregation": "Median",
    "meaning": "Y items with aggregation (areas stack per series)"
   },
   "LineChartOutput": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "2nd Y axis"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split; '(Y-Selections)' for multiple Y"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split (page/cell grouping) column names; may include \"(Y-Selections)\""
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split column names (strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split column names (strings)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "Real example WB_General_Plotting 'OtherPlot/Area Chart' uses new-style items (version '0.2.35', formulaInfo {useAggregation,type,filterTypes,...}). Same validation/data flow as line; settingValues.areaOpacity used for legend opacity. Area not in SplitEnum (no Split-panel spec). multiFilters: multiFilters is built by front-end helper gd()/W(): with no splits/markers it is [[{type:'filter_id',filter…",
  "menu": "Graph > Area Chart"
 },
 {
  "key": "polar",
  "title": "Polar Plot",
  "sheetType": 139,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "'Real' component column (numeric, single)"
   },
   "yAxisArr": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "'Image' (imaginary) component column (numeric, single)"
   },
   "realSeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series split"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split (column names, strings). Special token '(Y-Selections)'/'(X-Selections)' colors by axis column."
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol (marker shape) split, column names"
   },
   "SizeSplit": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Size-by column (bubble), single column name"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split (trellis rows), column names"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split (trellis columns), column names"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix/page split, column names"
   }
  },
  "fixed": {},
  "yAxisMirror": true,
  "confidence": "medium",
  "notes": "PolarXYSettings @8852501 emits {XAxis,yAxisArr,YAxis:[]} (labelled Real/Image in UI); PolarPlotTable @8864748, data call @8884000 via et.fr with getScatterDrawData, valueColumns = XAxis∪yAxisArr values; splitArr includes Series/Symbol/realSeries. No demo example; built from code.",
  "menu": "Graph > Polar Plot"
 },
 {
  "key": "boxplot",
  "title": "Box Plot (Vertical)",
  "sheetType": 101,
  "roles": {
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "UI 'YAxis' (split item YAxisSplit): numeric columns whose distribution is boxed; items {value,label,aliasName}. With >1 column the UI auto-adds '(Y-Selections)' to SeriesSplit/Matrix/Row/Column split so each column gets …"
   },
   "XAxis": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "UI 'XAxis': category/grouping columns on x (items {value,label,aliasName}); values are appended to chartSplitBy"
   },
   "LineChartOutput": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "UI 'Second YAxis' (DoubleYAxisSplit): aggregated expression items {id:'Median([col])',formula,aggregation,value,label,aliasName} drawn as line on 2nd axis"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series Split: category columns coloring boxes side by side (strings)"
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol Split (separate Symbol panel) for points"
   },
   "SizeSplit": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Size Split: single numeric column sizing points"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row Split: category columns, one panel row per value (array of column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column Split: category columns, one panel column per value (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix Split: category columns, one sub-chart page/cell per value (strings)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "Created from Graph menu -> handleAddSheet({type}) -> report/addSheet(type=sheet_type). Roles are set in the Split Panel (not a dialog); split component emits handleChangeSplitObj -> chartOptions. Split-panel item names differ from chartOptions keys (XAxisSplit->XAxis, YAxisSplit->yAxisArr, DoubleYAxisSplit->LineChartOutput). multiFilters is built by c.gd({splitArr,contains,plotId,dataFilters:{tabl…",
  "menu": "Graph > Box Plot > Vertical"
 },
 {
  "key": "h-boxplot",
  "title": "Box Plot (Horizontal)",
  "sheetType": 126,
  "roles": {
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "UI 'XAxis' (numeric, horizontal value axis) is STORED in chartOptions.yAxisArr (component maps XAxis<->yAxisArr). >1 column auto-adds '(X-Selections)' to SeriesSplit"
   },
   "XAxis": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "UI 'YAxis' (category grouping on vertical axis) is stored in chartOptions.XAxis"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series Split (strings)"
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol Split"
   },
   "SizeSplit": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Size Split numeric column"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row Split: category columns, one panel row per value (array of column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column Split: category columns, one panel column per value (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix Split: category columns, one sub-chart page/cell per value (strings)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "medium",
  "notes": "Graph > Box Plot > Horizontal exists directly in the 4.3.2 menu (manual describes Switch Graph). Same payload as boxplot but absData=settingValues.isXAbs, selection marker '(X-Selections)'. No demo-workbook example found; key swap verified in HBox split component (o={XAxis:'YAxis',yAxisArr:'XAxis'}). Created from Graph menu -> handleAddSheet({type}) -> report/addSheet(type=sheet_type). Roles are s…",
  "menu": "Graph > Box Plot > Horizontal"
 },
 {
  "key": "simpleBox",
  "title": "Box Plot From Stats",
  "sheetType": 134,
  "roles": {
   "Max": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "numeric column holding maximum (array with one {value,label,aliasName})"
   },
   "P75": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "upper quartile column"
   },
   "P50": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "median column"
   },
   "P25": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "lower quartile column"
   },
   "Min": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "minimum column"
   },
   "XAxis": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "x categories (value/category/time columns)"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series Split (strings)"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row Split: category columns, one panel row per value (array of column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column Split: category columns, one panel column per value (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix Split: category columns, one sub-chart page/cell per value (strings)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "medium",
  "notes": "Validation strings: 'Please select Max/P75/P50/P25/Min', 'The Max should be number'. Response data[]: {chartKey, series} rows per split. Split panel SimpleBoxSplitSettings (Max..Min single+required). No demo example. Created from Graph menu -> handleAddSheet({type}) -> report/addSheet(type=sheet_type). Roles are set in the Split Panel (not a dialog); split component emits handleChangeSplitObj -> c…",
  "menu": "Graph > Box Plot > From Stats"
 },
 {
  "key": "histogram",
  "title": "Histogram (Vertical)",
  "sheetType": 105,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "numeric/datetime columns to bin; items {value,label,aliasName, filteroutType?} where filteroutType 'Outliers'|1 removes outliers. >1 column: '(X-Selections)' must be in Matrix/Row/Column/Series split (UI auto-adds to Ser…"
   },
   "histoXAxisObj": {
    "required": false,
    "multiple": false,
    "style": "plain",
    "meaning": "{filteroutType:0|1} default outlier option"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series Split: overlay/stack bars by category"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row Split: category columns, one panel row per value (array of column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column Split: category columns, one panel column per value (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix Split: category columns, one sub-chart page/cell per value (strings)"
   }
  },
  "fixed": {
   "histoXAxisObj": {
    "filteroutType": 1
   }
  },
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "series=true when SeriesSplit contains '(X-Selections)' and no panel split does; xscale/xmin/xmax from settingValues.histogram isXSameScale/XMin/XMax; histogramBar (bin start/interval) is optional and derived from getMinmax axisScale. Response data[] items {chartKey, ...bins}. Demo examples: 'Histogram', 'Distribution/Histogram'. Created from Graph menu -> handleAddSheet({type}) -> report/addSheet(…",
  "menu": "Graph > Histogram > Vertical"
 },
 {
  "key": "h-histogram",
  "title": "Histogram (Horizontal)",
  "sheetType": 125,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "UI 'YAxis' (split item YAxisSplit) but STORED in chartOptions.XAxis: numeric/datetime columns to bin; >1 column auto-adds '(Y-Selections)' to SeriesSplit"
   },
   "histoXAxisObj": {
    "required": false,
    "multiple": false,
    "style": "plain",
    "meaning": "{filteroutType:0|1}"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series Split"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row Split: category columns, one panel row per value (array of column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column Split: category columns, one panel column per value (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix Split: category columns, one sub-chart page/cell per value (strings)"
   }
  },
  "fixed": {
   "histoXAxisObj": {
    "filteroutType": 1
   }
  },
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "Directly in Graph > Histogram > Horizontal menu. Demo example sheet 'Histogram' (type 125) confirms chartOptions.XAxis. Created from Graph menu -> handleAddSheet({type}) -> report/addSheet(type=sheet_type). Roles are set in the Split Panel (not a dialog); split component emits handleChangeSplitObj -> chartOptions. Split-panel item names differ from chartOptions keys (XAxisSplit->XAxis, YAxisSplit-…",
  "menu": "Graph > Histogram > Horizontal"
 },
 {
  "key": "cdf",
  "title": "CDF Plot",
  "sheetType": 103,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "numeric columns whose distribution is plotted; >1 column auto-adds '(X-Selections)' to SeriesSplit"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "UI 'Color Split': category columns -> separate colored curves"
   },
   "realSeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series Split (separate Series panel); used instead of SeriesSplit+SymbolSplit when isRealSeries"
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol Split"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row Split: category columns, one panel row per value (array of column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column Split: category columns, one panel column per value (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix Split: category columns, one sub-chart page/cell per value (strings)"
   },
   "distributionValue": {
    "required": false,
    "multiple": false,
    "style": "plain",
    "meaning": "fitted distribution code string: '0' none (default), '1' Normal,'2' Lognormal,'3' Exponential,'4' Weibull,'5' Frechet,'6' Logistic,'7' Loglogistic,'8' LEV,'9' SEV"
   },
   "cdfY": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Y-axis scale, one of ['Percentile'] (default), ['Qnorm'], ['Probability'->stored as Percentile]"
   }
  },
  "fixed": {
   "cdfY": [
    "Percentile"
   ]
  },
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "cdf, qqplot and ppplot share one component (CDFPlotTable, chartType switch). method=settingValues.estimationMethod (1 hazen,2 benard,3 kaplan,4 herd); absData=isXAbs; percentList from statisticalTypesPercentiles; conf=confidenceLevel (0.95). dist for cdf = {0:none,1:normal,2:lognormal,3:exponential,4:weibull,5:frechet,6:logistic,7:loglogistic,8:lev,9:sev}[chartOptions.distributionValue]. Response …",
  "menu": "Graph > Probability Plots > CDF Plot"
 },
 {
  "key": "qqplot",
  "title": "QQ Plot",
  "sheetType": 124,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "numeric columns whose distribution is plotted; >1 column auto-adds '(X-Selections)' to SeriesSplit"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "UI 'Color Split': category columns -> separate colored curves"
   },
   "realSeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series Split (separate Series panel); used instead of SeriesSplit+SymbolSplit when isRealSeries"
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol Split"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row Split: category columns, one panel row per value (array of column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column Split: category columns, one panel column per value (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix Split: category columns, one sub-chart page/cell per value (strings)"
   },
   "qqYAxisArr": {
    "required": false,
    "multiple": false,
    "style": "plain",
    "meaning": "optional Y-axis label item (display only)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "medium",
  "notes": "graphics/qqplot/run in api.txt is used only by DOE optimizer (report/getDoeOptQQPlot), not by this chart. cdf, qqplot and ppplot share one component (CDFPlotTable, chartType switch). method=settingValues.estimationMethod (1 hazen,2 benard,3 kaplan,4 herd); absData=isXAbs; percentList from statisticalTypesPercentiles; conf=confidenceLevel (0.95). dist for cdf = {0:none,1:normal,2:lognormal,3:expone…",
  "menu": "Graph > Probability Plots > QQ Plot"
 },
 {
  "key": "ppplot",
  "title": "PP Plot",
  "sheetType": 140,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "numeric columns whose distribution is plotted; >1 column auto-adds '(X-Selections)' to SeriesSplit"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "UI 'Color Split': category columns -> separate colored curves"
   },
   "realSeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series Split (separate Series panel); used instead of SeriesSplit+SymbolSplit when isRealSeries"
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol Split"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row Split: category columns, one panel row per value (array of column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column Split: category columns, one panel column per value (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix Split: category columns, one sub-chart page/cell per value (strings)"
   },
   "ppXAxisArr": {
    "required": false,
    "multiple": false,
    "style": "plain",
    "meaning": "optional X-axis label item; default label 'Empirical Probabilities'"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "medium",
  "notes": "estimateMethod = {1:'hazen',2:'benard',3:'kaplan',4:'herd'}[settingValues.estimationMethod]. Response: code 0 -> data list with key/statisticalList per split. cdf, qqplot and ppplot share one component (CDFPlotTable, chartType switch). method=settingValues.estimationMethod (1 hazen,2 benard,3 kaplan,4 herd); absData=isXAbs; percentList from statisticalTypesPercentiles; conf=confidenceLevel (0.95).…",
  "menu": "Graph > Probability Plots > PP Plot"
 },
 {
  "key": "violin",
  "title": "Violin Plot",
  "sheetType": 130,
  "roles": {
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "Numeric or time Y columns (no aggregation); 'The YAxis should be number or time'"
   },
   "XAxis": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "Category columns for groups ('The XAxis should be category')"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split; '(Y-Selections)' allowed"
   },
   "SizeSplit": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "listed in judgeFilterChange mapping; not used in data request"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split (page/cell grouping) column names; may include \"(Y-Selections)\""
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split column names (strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split column names (strings)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "yformula built with Bh({aggregation: settingValues.isYAbs?'Abs':'None', value}); series=true when SeriesSplit contains '(Y-Selections)' not in other splits; needScatter = settingValues.showPoints. Response {violinData, boxData, scatterData}. Real example WB_General_Plotting 'OtherPlot/Violin Plot'. multiFilters: multiFilters is built by front-end helper gd()/W(): with no splits/markers it is [[{ty…",
  "menu": "Graph > Violin Plot"
 },
 {
  "key": "intervalplot",
  "title": "Interval Plot",
  "sheetType": 127,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "X items (numeric/time/category), sent with aggregation None"
   },
   "yAxisArr": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Numeric Y column (manual: single); >1 needs '(Y-Selections)' split ('The YAxis should be number')"
   },
   "upper": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Upper bound column (must differ from lower)"
   },
   "lower": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Lower bound column"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color/series split"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split (page/cell grouping) column names; may include \"(Y-Selections)\""
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split column names (strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split column names (strings)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "medium",
  "notes": "settingValues.intervalplot.derivation: 2 = from statistics (front end requests Mean, Count and (if distribution=='normal') Stddev of Y and computes CI), 1 = from data columns (requests upperBound[0]/lowerBound[0] with aggregation None; bound columns come from settingValues.upperBound/lowerBound and chartOptions upper/lower). Formula-string bracket form with isTransformBracket:false not verified. V…",
  "menu": "Graph > Interval Plot"
 },
 {
  "key": "barplot",
  "title": "Bar Plot (Vertical)",
  "sheetType": 108,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "Category axis column(s), no aggregation ('Please select XAxis without aggregation'); multiple X columns nest categories"
   },
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "agg_bracket",
    "aggregation": "Count",
    "meaning": "Bar values; each item must carry an aggregation (Count/Mean/Median/Sum/...) ('Please select YAxis with aggregation'). UI title 'YAxis' (split name YAxisSplit)"
   },
   "LineChartOutput": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "Second Y axis (UI 'Second YAxis', split DoubleYAxisSplit), aggregated items drawn on right axis"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series (color) split - plain column-name strings"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split: one sub-plot page/cell per distinct value combination; plain column-name strings; may contain '(Y-Selections)' when several Y items"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split of the plot grid (column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split of the plot grid (column-name strings)"
   }
  },
  "fixed": {
   "Aggregation": [
    "Mean"
   ],
   "cdfY": [
    "Percentile"
   ]
  },
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "Settings component BarSplitSettings/BarXYSettings (split XAxisSplit->XAxis, YAxisSplit->yAxisArr, DoubleYAxisSplit->LineChartOutput). If >1 Y item, '(Y-Selections)' must appear in Matrix/Row/Column/Series split. Real examples in WB_General_Plotting 'BarPlot/Vertical'. Payload built by helper Jl.le({getLineDataFunc,multiFilters,selectedSplitObj,yselections}); response data[].splits/values. Column i…",
  "menu": "Graph > Bar Plot > Vertical"
 },
 {
  "key": "h-barplot",
  "title": "Bar Plot (Horizontal)",
  "sheetType": 120,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "Category axis (shown vertically; UI title 'YAxis', split YAxisSplit) - no aggregation"
   },
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "agg",
    "aggregation": "Count",
    "meaning": "Bar length values with aggregation (UI title 'XAxis', split XAxisSplit). SplitEnum PlotKepMap h_bar:{XAxis:'yAxisArr',YAxis:'XAxis'}"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series/color split (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split: one sub-plot page/cell per distinct value combination; plain column-name strings; may contain '(Y-Selections)' when several Y items"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split of the plot grid (column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split of the plot grid (column-name strings)"
   }
  },
  "fixed": {
   "Aggregation": [
    "Mean"
   ],
   "cdfY": [
    "Percentile"
   ]
  },
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "HBarSplitSettings (XAxisSplit, YAxisSplit both required). Stored keys are swapped relative to UI labels. With multiple value columns '(Y-Selections)' must be in a split ('With multiple X-axis on bottom...'). Column item shape {value,label,aliasName}; aggregated items add {aggregation,id:'Agg(col)'} (formula string sent to backend is Agg([col]), plain column is [col]). Aggregation codes (Vuex chart…",
  "menu": "Graph > Bar Plot > Horizontal"
 },
 {
  "key": "bar3D",
  "title": "3D Bar Plot",
  "sheetType": 143,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "X category column (single)"
   },
   "yAxisArr": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Y category column (single). Bar3DSplitSettings emits UI YAxis into yAxisArr and sets YAxis:[]"
   },
   "ZAxis": {
    "required": true,
    "multiple": false,
    "style": "agg",
    "aggregation": "Mean",
    "meaning": "Bar height; must have aggregation ('Please select ZAxis with aggregation'); default method settingValues.zStatisticType"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series split (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split: one sub-plot page/cell per distinct value combination; plain column-name strings; may contain '(Y-Selections)' when several Y items"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split of the plot grid (column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split of the plot grid (column-name strings)"
   }
  },
  "fixed": {
   "Aggregation": [
    "Mean"
   ],
   "cdfY": [
    "Percentile"
   ]
  },
  "yAxisMirror": true,
  "confidence": "medium",
  "notes": "No saved example found in demo workbooks; content built from Bar3DSplitSettings.handleChangeSplitObj ({SeriesSplit,RowSplit,ColumnSplit,MatrixSplit,XAxis,yAxisArr,YAxis:[],ZAxis}). Manual says numeric single columns for X/Y/Z. Validation: 'Please select XAxis/YAxis/ZAxis'; max 15 plots. Column item shape {value,label,aliasName}; aggregated items add {aggregation,id:'Agg(col)'} (formula string sent…",
  "menu": "Graph > 3D Bar Plot"
 },
 {
  "key": "combination",
  "title": "Combination Chart",
  "sheetType": 123,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "Category axis column(s)"
   },
   "yAxisArr": {
    "required": false,
    "multiple": true,
    "style": "agg",
    "aggregation": "Mean",
    "meaning": "1st Y axis (bars) aggregated items; at least one of yAxisArr/LineChartOutput required"
   },
   "LineChartOutput": {
    "required": false,
    "multiple": true,
    "style": "agg",
    "aggregation": "Mean",
    "meaning": "2nd Y axis (lines) aggregated items"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Series split (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split: one sub-plot page/cell per distinct value combination; plain column-name strings; may contain '(Y-Selections)' when several Y items"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split of the plot grid (column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split of the plot grid (column-name strings)"
   }
  },
  "fixed": {
   "Aggregation": [
    "Mean"
   ],
   "cdfY": [
    "Percentile"
   ]
  },
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "Uses LineSplitSettings (XAxis required; YAxis, Second YAxis, Matrix/Row/Column/Series). Validation 'Please select XAxis', 'Please select YAxis' (if both Y lists empty), multiple Y needs '(Y-Selections)' in a split. Default aggregations from Config > Default Chart Settings. Column item shape {value,label,aliasName}; aggregated items add {aggregation,id:'Agg(col)'} (formula string sent to backend is…",
  "menu": "Graph > Combination"
 },
 {
  "key": "pie",
  "title": "Pie Chart",
  "sheetType": 119,
  "roles": {
   "ColorBy": {
    "required": true,
    "multiple": true,
    "style": "string",
    "meaning": "Slice categories (plain column-name strings)"
   },
   "SizeBy": {
    "required": true,
    "multiple": false,
    "style": "agg",
    "aggregation": "Median",
    "meaning": "Slice size: one aggregated item {value,aggregation,...}"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split: one sub-plot page/cell per distinct value combination; plain column-name strings; may contain '(Y-Selections)' when several Y items"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split of the plot grid (column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split of the plot grid (column-name strings)"
   }
  },
  "fixed": {
   "Aggregation": [
    "Mean"
   ],
   "cdfY": [
    "Percentile"
   ]
  },
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "PieSplitSettings: SizeBy required single, ColorBy required. Validation 'Please select Size By' / 'Please select Color By'. yselections aggregation is a numeric code from statistic list h9('lineNumber') (Median=3 per chart.state.Aggregation). Response data[].key.$y.ycolumn. Column item shape {value,label,aliasName}; aggregated items add {aggregation,id:'Agg(col)'} (formula string sent to backend is…",
  "menu": "Graph > Pie Chart"
 },
 {
  "key": "mosaic",
  "title": "Mosaic Plot",
  "sheetType": 128,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "Category column(s) along X (items {value,label,aliasName})"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "UI title 'YAxis': category column(s) stacked vertically / legend (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split: one sub-plot page/cell per distinct value combination; plain column-name strings; may contain '(Y-Selections)' when several Y items"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split of the plot grid (column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split of the plot grid (column-name strings)"
   }
  },
  "fixed": {
   "Aggregation": [
    "Mean"
   ],
   "cdfY": [
    "Percentile"
   ]
  },
  "yAxisMirror": false,
  "confidence": "medium",
  "notes": "MosaicSplitSettings (XAxisSplit required, SeriesSplit titled YAxis). Payload from getMosaicChartData: count (aggregation 9=Count) of first X column grouped by all splits+series+X. No saved example in demo workbooks. Column item shape {value,label,aliasName}; aggregated items add {aggregation,id:'Agg(col)'} (formula string sent to backend is Agg([col]), plain column is [col]). Aggregation codes (Vu…",
  "menu": "Graph > Mosaic Plot"
 },
 {
  "key": "scatter3D",
  "title": "Scatter 3D",
  "sheetType": 116,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "X numeric column (only first item used)"
   },
   "yAxisArr": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Y numeric column (only first used); YAxis mirrors it"
   },
   "ZAxis": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Z numeric column (only first used)"
   },
   "ColorBy": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "continuous colour column item {id,value,label,aliasName,aggregation:''} (used by surface; optional)"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split (column names, strings). Special token '(Y-Selections)'/'(X-Selections)' colors by axis column."
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol (marker shape) split, column names"
   },
   "SizeSplit": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Size-by column (bubble), single column name"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split (trellis rows), column names"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split (trellis columns), column names"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix/page split, column names"
   }
  },
  "fixed": {},
  "yAxisMirror": true,
  "confidence": "high",
  "notes": "Component shared with Surface (SurfaceSymbolSettings region, getDrawChartData @~8118000): valueColumns = [x,y,z] ∪ SeriesSplit ∪ SymbolSplit ∪ SizeSplit (surface instead adds ColorBy); chartSplitBy = Matrix∪Row∪Column; multiFilters=gd(...). Response data[] {key, data:{col:[...]}} stored as 'points'. Real example: WB_General_Plotting 'Scatter3D' (Demo_3D table).",
  "menu": "Graph > Scatter 3D"
 },
 {
  "key": "contour",
  "title": "Contour Plot",
  "sheetType": 109,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Numeric X coordinate column"
   },
   "yAxisArr": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Numeric Y coordinate column (component reads yAxisArr; saved files also mirror it in YAxis)"
   },
   "YAxis": {
    "required": false,
    "multiple": false,
    "style": "plain",
    "meaning": "Mirror of yAxisArr kept in saved content"
   },
   "ColorBy": {
    "required": true,
    "multiple": false,
    "style": "plain_agg",
    "meaning": "Numeric Z/value column interpolated into contours (item may carry aggregation '' )"
   },
   "SizeSplit": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Size split for overlay points"
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol split (strings)"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split: one sub-plot page/cell per distinct value combination; plain column-name strings; may contain '(Y-Selections)' when several Y items"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split of the plot grid (column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split of the plot grid (column-name strings)"
   }
  },
  "fixed": {
   "Aggregation": [
    "Mean"
   ],
   "cdfY": [
    "Percentile"
   ]
  },
  "yAxisMirror": true,
  "confidence": "high",
  "notes": "ContourSplitSettings: XAxis single required, YAxis single required, Color By single required, SizeSplit single. Validation 'Please select XAxis/YAxis/Color By'; LogValue colorBy needs positive values. surfacePlot/run payload: {tableId,filters,xaxis,yaxis,zaxis,colorBy:null,groupBy,standardize:true,shape:[50,50],centerX,centerY,diameter,method:'idw'|'kriging',options}. Column item shape {value,labe…",
  "menu": "Graph > Contour"
 },
 {
  "key": "surface",
  "title": "Surface Plot",
  "sheetType": 115,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Numeric X"
   },
   "YAxis": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Numeric Y (saved files mirror into yAxisArr)"
   },
   "ZAxis": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Numeric Z (surface height)"
   },
   "ColorBy": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Optional numeric color column"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split: one sub-plot page/cell per distinct value combination; plain column-name strings; may contain '(Y-Selections)' when several Y items"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split of the plot grid (column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split of the plot grid (column-name strings)"
   }
  },
  "fixed": {
   "Aggregation": [
    "Mean"
   ],
   "cdfY": [
    "Percentile"
   ]
  },
  "yAxisMirror": true,
  "confidence": "high",
  "notes": "SurfaceSplitSettings (shared with scatter3D; surface adds ColorBy single). Validation 'Please select XAxis/YAxis/ZAxis', axes must be numeric, max 15 plots. Points call: {multiFilters,chartSplitBy,valueColumns:[x,y,z,(color)],tableId}. method from settingValues (1=idw, 2=kriging with variogram). Column item shape {value,label,aliasName}; aggregated items add {aggregation,id:'Agg(col)'} (formula st…",
  "menu": "Graph > Surface Plot"
 },
 {
  "key": "heatMap",
  "title": "Heat Map",
  "sheetType": 106,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "X category columns (or one continuous numeric column, binned by interval)"
   },
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "Y category columns (or one continuous column)"
   },
   "ColorBy": {
    "required": false,
    "multiple": false,
    "style": "agg",
    "aggregation": "Mean",
    "meaning": "Cell value: one aggregated numeric item; when absent cells show counts"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split: one sub-plot page/cell per distinct value combination; plain column-name strings; may contain '(Y-Selections)' when several Y items"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split of the plot grid (column-name strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split of the plot grid (column-name strings)"
   }
  },
  "fixed": {
   "Aggregation": [
    "Mean"
   ],
   "cdfY": [
    "Percentile"
   ]
  },
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "HeatMapSplitSettings (XAxis req, YAxis req, ColorBy single). intervals: type 1 = numeric axis {name,interval,minorTick,startPoint}, type 2 = category. Validation 'Please select XAxis/YAxis', only one continuous column per axis, ColorBy must be numeric. Column item shape {value,label,aliasName}; aggregated items add {aggregation,id:'Agg(col)'} (formula string sent to backend is Agg([col]), plain co…",
  "menu": "Graph > Heat Map"
 },
 {
  "key": "ternary",
  "title": "Ternary Plot",
  "sheetType": 142,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": false,
    "style": "formula",
    "meaning": "X component (numeric, single; values in [0,1], x+y+z=1)"
   },
   "yAxisArr": {
    "required": true,
    "multiple": false,
    "style": "formula",
    "meaning": "Y component"
   },
   "ZAxis": {
    "required": true,
    "multiple": false,
    "style": "formula",
    "meaning": "Z component"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split (column names, strings). Special token '(Y-Selections)'/'(X-Selections)' colors by axis column."
   },
   "SymbolSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Symbol (marker shape) split, column names"
   },
   "SizeSplit": {
    "required": false,
    "multiple": false,
    "style": "string",
    "meaning": "Size-by column (bubble), single column name"
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split (trellis rows), column names"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split (trellis columns), column names"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix/page split, column names"
   }
  },
  "fixed": {},
  "yAxisMirror": true,
  "confidence": "medium",
  "notes": "TernarySplitSettings @8929533 updateSelectedSplit emits {SeriesSplit,RowSplit,ColumnSplit,MatrixSplit,SizeSplit, XAxis,yAxisArr,ZAxis}; symbol panel emits SymbolSplit. Data call @8995000: valueColumns = XAxis∪yAxisArr∪ZAxis∪sizeBy via et.fr formula mode. Points violating x+y+z=1 are dropped with a notice. No demo example; built from code.",
  "menu": "Graph > Ternary Plot"
 },
 {
  "key": "parallel",
  "title": "Parallel Coordinate Plot",
  "sheetType": 107,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": ">=2 columns, one parallel axis each ('The XAxis must be greater than 1')"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split column names"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split (page/cell grouping) column names; may include \"(Y-Selections)\""
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split column names (strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split column names (strings)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "high",
  "notes": "Response rows [{key,...}] grouped per split cell. Validation: 'Please select XAxis', 'The XAxis must be greater than 1'. Real example WB_General_Plotting 'Parallel'. multiFilters: multiFilters is built by front-end helper gd()/W(): with no splits/markers it is [[{type:'filter_id',filterId:`${tableId}_${tableFiltersId}`}]] (server-cached table filter); alternatively explicit [{column,type:'range',l…",
  "menu": "Graph > Parallel"
 },
 {
  "key": "sankey",
  "title": "Sankey Plot",
  "sheetType": 131,
  "roles": {
   "XAxis": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": ">=2 category columns = Sankey stages, left to right ('The XAxis must be greater than 1')"
   },
   "yAxisArr": {
    "required": false,
    "multiple": true,
    "style": "agg",
    "aggregation": "Count",
    "meaning": "Flow weight with aggregation, e.g. Count(col); >1 needs '(Y-Selections)' split"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split column names"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split (page/cell grouping) column names; may include \"(Y-Selections)\""
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split column names (strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split column names (strings)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "medium",
  "notes": "chartSplitBy = unique(Row+Col+Matrix+SeriesSplit+XAxis values) minus '(Y-Selections)'. yselections aggregation is mapped through option lists h9('lineNumber')/h9('lineString') (name->value) - exact code values unresolved. Response rows {key:{...,$y:{ycolumn,aggregation}}, data:[{value}]}. Real example WB_General_Plotting 'OtherPlot/Sankey Plot'. multiFilters: multiFilters is built by front-end hel…",
  "menu": "Graph > Sankey Plot"
 },
 {
  "key": "gantt",
  "title": "Gantt Chart",
  "sheetType": 132,
  "roles": {
   "StartTime": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Time-type column item [{value,label,aliasName}] ('The Start Time should be time')"
   },
   "EndTime": {
    "required": true,
    "multiple": false,
    "style": "plain",
    "meaning": "Time-type column item ('The End Time should be time')"
   },
   "yAxisArr": {
    "required": true,
    "multiple": true,
    "style": "plain",
    "meaning": "Category columns for the task rows"
   },
   "SeriesSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Color split column names"
   },
   "MatrixSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Matrix split (page/cell grouping) column names; may include \"(Y-Selections)\""
   },
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Row split column names (strings)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "string",
    "meaning": "Column split column names (strings)"
   }
  },
  "fixed": {},
  "yAxisMirror": false,
  "confidence": "medium",
  "notes": "No workbook example; keys from Gantt checkSplitAndErrorTip/getGanttChartData and judgeFilterChange mapping ({StartTime,EndTime,yAxisArr,splits}). Messages: 'Please select Start Time','Please select End Time','Please select YAxis'. Response [{chartKey, series}] grouped per split cell. Column type 4 = time. multiFilters: multiFilters is built by front-end helper gd()/W(): with no splits/markers it i…",
  "menu": "Graph > Gantt Chart"
 },
 {
  "key": "crosstable",
  "title": "Cross Tab",
  "sheetType": 205,
  "roles": {
   "RowSplit": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "Row grouping columns - items {value,label,aliasName} (NOT plain strings here)"
   },
   "ColumnSplit": {
    "required": false,
    "multiple": true,
    "style": "plain",
    "meaning": "Column grouping columns; include pseudo item {value:'(Columns)',label:'(Columns)'} to place statistics across columns when several StatisticsType"
   },
   "StatisticsType": {
    "required": true,
    "multiple": true,
    "style": "agg",
    "aggregation": "Count",
    "meaning": "Calculated cells: items {aliasName,aggregation,value,label,id:'Agg(col)',col,method,isError:false}"
   },
   "RemoveEmptyCategory": {
    "required": false,
    "multiple": false,
    "style": "plain",
    "meaning": "boolean"
   }
  },
  "fixed": {
   "RemoveEmptyCategory": false
  },
  "yAxisMirror": false,
  "confidence": "medium",
  "notes": "Static type (staticType 205). Its settings/plot component is not in renderer.js (only i18n strings + SplitEnum: RequiredKepMap cross_table:['StatisticsType'], AddColumnsInSplit ['Column','Row']); probably loaded from a plugin/chunk. Saved chartOptions also carry many unrelated stats defaults (Stepwise, Direction, SPCForm...) which can be omitted. Endpoint inferred from createCorssTable payload {fi…",
  "menu": "Graph > Cross Tab"
 }
];
