// Generated from DataPro Desktop 4.3.2's bundle and checked against its backend; see scripts/desktop-batch2-e2e.mjs.
// status: verified = ran on DataPro 4.3.2; unverified = documented but not run; app_error = DataPro itself fails; unavailable = no compute call.
/* eslint-disable */
export const STATS_CATALOG: StatsEntry[] = [
 {
  "key": "distribution",
  "title": "Distribution (Distribution Analysis)",
  "section": "Basic Statistics",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/distributionAnalysis/run",
  "tableField": "tableId",
  "filterKey": "filter",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "Response column names (UI: Response.map(e=>e.value))"
   },
   "splitBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "Row-split (group-by) column names"
   },
   "metrics": {
    "type": "object<string,array>",
    "required": false,
    "default": {},
    "meaning": "Statistics to compute grouped by category key: central, dispersion, sample_info, extremes_sums, distribution, confint, advanced. Values are metric ids: central:[mean,median,mode,trimmed_mean,geometric_mean,robust_mean]; dispersion:[stddev,variance,range,25,75,…"
   },
   "metricParams": {
    "type": "object",
    "required": false,
    "meaning": "{confidence: 0.95 (fraction; UI ConfidenceLevel default 95 -> 0.95), percentiles:[numbers], trimmed_proportion: fraction (UI % /100), outlier_iqr_k, outlier_sigma_k, autocorr_lags}"
   }
  },
  "example": {
   "variables": [
    "Vth"
   ],
   "splitBy": [
    "Lot"
   ],
   "metrics": {
    "central": [
     "mean",
     "median"
    ],
    "dispersion": [
     "stddev",
     25,
     75,
     "iqr"
    ],
    "sample_info": [
     "sampleSize",
     "n_miss"
    ],
    "extremes_sums": [
     "min",
     "max"
    ],
    "distribution": [
     "skewness",
     "kurtosis"
    ],
    "confint": [
     "mean_ci"
    ]
   },
   "metricParams": {
    "confidence": 0.95,
    "percentiles": [
     1,
     5,
     50,
     95,
     99
    ]
   }
  },
  "response": "data.data = array of per (group,variable) rows: {key:{<splitCol>:value}, variable, sample_info:{valueCounts (categorical)}, central, dispersion:{..., quantiles:{<pct>:value}}, extremes_sums, distribution, confint, advanced, percentileResult:{<pct>:value}}; data.message = optional warning",
  "notes": "Sub-calls on the same sheet: (1) chart/getDistributionFit -> POST /api/v1/g/stats/distributionAnalysis/distribution/fit, payload {tableId, multiFilters:[filters], variable:'<col>', distributionList:[ 'normal','lognormal','lognormal(3-parameter)','exponential','exponential(2-parameter)','weibull','weibull(3-parameter)','loglogistic','loglogistic(3-parameter)','lev','sev','frechet','frechet(3-parameter)','studentt','gamma','cauchy','shash','johnson','gaussian2','gaussian3','logistic' ]}, returns p…"
 },
 {
  "key": "distribution_fit",
  "title": "Distribution - fit parametric distributions",
  "section": "Basic Statistics",
  "status": "app_error",
  "why": "DataPro 4.3.2's own Python fails here (No module named 'ContinuousDistributions'); may work in later versions.",
  "endpoint": "/api/v1/g/stats/distributionAnalysis/distribution/fit",
  "tableField": "tableId",
  "filterKey": "multiFilters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variable": {
    "type": "string",
    "required": true,
    "meaning": "single numeric column name"
   },
   "distributionList": {
    "type": "string[]",
    "required": true,
    "enum": [
     "normal",
     "lognormal",
     "lognormal(3-parameter)",
     "exponential",
     "exponential(2-parameter)",
     "weibull",
     "weibull(3-parameter)",
     "loglogistic",
     "loglogistic(3-parameter)",
     "lev",
     "sev",
     "frechet",
     "frechet(3-parameter)",
     "studentt",
     "gamma",
     "cauchy",
     "shash",
     "johnson",
     "gaussian2",
     "gaussian3",
     "logistic"
    ],
    "meaning": "distributions to fit"
   }
  },
  "example": {
   "variable": "Vth",
   "distributionList": [
    "normal",
    "lognormal",
    "weibull"
   ]
  },
  "response": "data = object keyed by distribution with fit parameters / goodness-of-fit (AICc etc.)",
  "notes": "Called from the Distribution sheet for the selected variable/group; the UI passes the group-specific filter."
 },
 {
  "key": "distribution_tolerance",
  "title": "Distribution - tolerance interval",
  "section": "Basic Statistics",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/distributionAnalysis/toleranceInterval",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variable": {
    "type": "string",
    "required": true,
    "meaning": "numeric column name"
   },
   "confidence": {
    "type": "number",
    "required": true,
    "meaning": "confidence level"
   },
   "coverage": {
    "type": "number",
    "required": true,
    "meaning": "proportion of population covered"
   },
   "method": {
    "type": "integer",
    "required": true,
    "enum": [
     0,
     1
    ],
    "meaning": "0 Assume Normal Distribution, 1 Nonparametric"
   },
   "type": {
    "type": "integer",
    "required": true,
    "enum": [
     0,
     1,
     2
    ],
    "meaning": "0 two-sided, 1 one-sided lower limit, 2 one-sided upper limit"
   }
  },
  "example": {
   "variable": "Vth",
   "confidence": 0.95,
   "coverage": 0.99,
   "method": 0,
   "type": 0
  },
  "response": "rows {method,n,mean,std,proportion,lower,upper,k,conf,actConf}",
  "notes": "Field list taken from hA.Lk ['confidence','coverage','method','type','display'] minus display; numeric scale of confidence/coverage (fraction vs percent) not verified."
 },
 {
  "key": "correlation",
  "title": "Correlation (pairwise ranking)",
  "section": "Basic Statistics",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/correlation/getSummary",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "Y column names (RankingYAxis)"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "X column names (RankingXAxis)"
   },
   "logX": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "log-transform X (ignored for Spearman)"
   },
   "logY": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "log-transform Y"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "group-by column names"
   },
   "algorithm": {
    "type": "integer",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 Pearson, 2 Spearman"
   }
  },
  "example": {
   "responses": [
    "Yield"
   ],
   "variables": [
    "Vth",
    "Idsat"
   ],
   "logX": false,
   "logY": false,
   "groupBy": [],
   "algorithm": 1
  },
  "response": "data.summary = [{key:{group cols}, variable, response, count, nmiss, r, r2, adjustedr2, slope, pvalue}]; data.plotdata = {<col>:[{key, rank, rowId}]} (Spearman ranks)",
  "notes": "Scatter plots on the sheet come from chart endpoints (getNewScatterData etc.), not needed for numbers."
 },
 {
  "key": "corr_matrix",
  "title": "Correlation Matrix",
  "section": "Basic Statistics",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/correlation/getSummary",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "same list as variables (sheet 'Levels' columns)"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "columns of the matrix (>=2)"
   },
   "logX": {
    "type": "boolean",
    "required": false,
    "default": false
   },
   "logY": {
    "type": "boolean",
    "required": false,
    "default": false
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": []
   },
   "algorithm": {
    "type": "integer",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 Pearson, 2 Spearman"
   }
  },
  "example": {
   "responses": [
    "A",
    "B",
    "C"
   ],
   "variables": [
    "A",
    "B",
    "C"
   ],
   "logX": false,
   "logY": false,
   "groupBy": [],
   "algorithm": 1
  },
  "response": "data.summary = [{variable,response,r,r2,pvalue,count,nmiss,slope,...}] (UI builds the matrix from r, skipping self-pairs)",
  "notes": "Corr Matrix sheet reuses the correlation endpoint with responses===variables; only called when >1 column selected. Cell scatter plots use chart/getStatisticValueCommon etc."
 },
 {
  "key": "distribution_calculator",
  "title": "Distribution Calculator",
  "section": "Basic Statistics",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/distributionCalculator/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "dist": {
    "type": "string",
    "required": true,
    "enum": [
     "normal",
     "binomial",
     "poisson",
     "hypergeometric",
     "exponential2p",
     "lognormal",
     "weibull3p"
    ],
    "meaning": "distribution"
   },
   "params": {
    "type": "number[]",
    "required": true,
    "meaning": "normal:[mean,stdDev]; binomial:[nTrials,pSuccess]; poisson:[lambda]; hypergeometric:[populationSize,numberOfSuccesses,sampleSize]; exponential2p:[threshold,lambda]; lognormal:[mu,sigma]; weibull3p:[threshold,lambda(scale),k(shape)]"
   },
   "calMode": {
    "type": "string",
    "required": true,
    "enum": [
     "v2p",
     "p2v"
    ],
    "meaning": "v2p value->probability, p2v probability->value"
   },
   "probType": {
    "type": "string",
    "required": false,
    "enum": [
     "le",
     "gt",
     "between",
     "outside"
    ],
    "meaning": "(v2p) X<=q, X>q, q1<X<=q2, X<=q1 or X>q2"
   },
   "quantiles": {
    "type": "number[]",
    "required": false,
    "meaning": "(v2p) [q] for le/gt, [q1,q2] for between/outside"
   },
   "quantType": {
    "type": "string",
    "required": false,
    "enum": [
     "ltail",
     "rtail",
     "interval",
     "ttail"
    ],
    "meaning": "(p2v) left-tail, right-tail, interval, two-tailed"
   },
   "probability": {
    "type": "number",
    "required": false,
    "meaning": "(p2v) probability"
   }
  },
  "example": {
   "dist": "normal",
   "params": [
    0,
    1
   ],
   "calMode": "v2p",
   "probType": "le",
   "quantiles": [
    1.96
   ]
  },
  "response": "data = {probability, quantiles:[...], actualProb, plotData:{x,y,plotType,lowerIdx,upperIdx,actualProb}}",
  "notes": "No table needed. UI is a modal (component in externals.js 'DistributionCalculator'), not a sheet. UI defaults: Normal mean 0 sd 1, binomial p .5 n 5, hypergeometric N 100 K 30."
 },
 {
  "key": "missing_values",
  "title": "Missing Values (imputation)",
  "section": "Explore",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/missingValues/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "column names to analyse"
   },
   "naMappings": {
    "type": "object<string,array>",
    "required": false,
    "default": {},
    "meaning": "per column extra values to treat as missing, e.g. {Col:['NA',-999]}"
   },
   "method": {
    "type": "string",
    "required": false,
    "enum": [
     "simple",
     "svd",
     "knn"
    ],
    "meaning": "imputation method; omit for none (UI default 'None' -> field omitted)"
   },
   "options": {
    "type": "object",
    "required": false,
    "default": {},
    "meaning": "svd:{k (number of singular vectors, default 1), max_iter (default 10)}; knn:{n_neighbors (default 10)}; simple:{<column>: fill value} (UI computes value from report/getMissValueStat mean/median/mode or user value)"
   }
  },
  "example": {
   "variables": [
    "A",
    "B",
    "C"
   ],
   "naMappings": {},
   "method": "knn",
   "options": {
    "n_neighbors": 10
   }
  },
  "response": "data = {countByColumn:[{variable,n,nmiss,rate}], countByPattern:[{...pattern cols, rate}], processedData:{<col>:[values]}, pattern:{<col>:[row indices missing]}}",
  "notes": "Helper report/getMissValueStat -> POST /api/v1/g/stats/missingStats/run payload {tableId, columnNames:[...], multiFilters:[filters]} returns [{key:<col>, mean, median, mode, ...}] used for 'Simple Filling'. Processed data can be converted to a new table by the UI ('_processed' suffix) — separate action, not part of run."
 },
 {
  "key": "outliers",
  "title": "Outliers (Outlier Detection)",
  "section": "Explore",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/outliers/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric column names (UI rejects category/time types); table must be <100000 rows"
   },
   "detector": {
    "type": "string",
    "required": true,
    "enum": [
     "univariate",
     "multivariate"
    ],
    "meaning": "UI detectionFor 1->univariate, 2->multivariate"
   },
   "algo": {
    "type": "string",
    "required": true,
    "enum": [
     "zscore",
     "tukeyFence",
     "gesd",
     "chauvenet",
     "iforest",
     "lof",
     "knn",
     "rpca"
    ],
    "meaning": "detection algorithm (UI detectionRatio 1..8)"
   },
   "options": {
    "type": "object",
    "required": true,
    "meaning": "zscore:{k:3}; tukeyFence:{k:1.5}; gesd:{alpha:0.05,max_iter:100}; chauvenet:{}; iforest:{n_estimators:10,contamination:0.01}; lof:{n_neighbors:10,contamination:0.01}; knn:{n_neighbors:10,contamination:0.01}; rpca:{max_iter:100}"
   },
   "handlingMethod": {
    "type": "string|null",
    "required": false,
    "enum": [
     "replace",
     "delete"
    ],
    "meaning": "omit to only detect"
   },
   "fillwith": {
    "type": "string|null",
    "required": false,
    "enum": [
     "missing",
     "mean",
     "median"
    ],
    "meaning": "value used when handlingMethod=replace"
   }
  },
  "example": {
   "variables": [
    "Vth",
    "Idsat"
   ],
   "options": {
    "k": 3
   },
   "detector": "univariate",
   "algo": "zscore"
  },
  "response": "data = {summary:[{variable,n,nmiss,outliers:[rowIds],rate,...}], testRes:{remark,rowid,statistics,threshold,x,lowThreshold,highThreshold,score,kth_neighbor,resid} (arrays, per selected variable), rowid, processedData}",
  "notes": "Callback-style: dispatch('report/getOutliersData',{data,success,callback}); success receives axios response, numbers in res.data.data."
 },
 {
  "key": "data_relation",
  "title": "Data Relation",
  "section": "Explore",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/dataRelation/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "response (Y) column names"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "variable (X) column names (sheet 'Levels')"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "group-by columns"
   },
   "methods": {
    "type": "object",
    "required": true,
    "default": {
     "nn": "pearson",
     "nc": "anova",
     "cn": "logistic",
     "cc": "lhr"
    },
    "meaning": "test per (response type, variable type) pair: nn numeric~numeric enum [pearson,spearman]; nc numeric response~category variable enum [anova]; cn category response~numeric variable enum [logistic]; cc category~category enum [chi2,lhr]"
   }
  },
  "example": {
   "responses": [
    "Yield"
   ],
   "variables": [
    "Vth",
    "Tool"
   ],
   "groupBy": [],
   "methods": {
    "nn": "pearson",
    "nc": "anova",
    "cn": "logistic",
    "cc": "lhr"
   }
  },
  "response": "data = {build:[{key:{group cols}, kind (1..4 pair type; 4 = logistic), response, variable, pValue, f, ... }], modelId}",
  "notes": "UI first deletes the previous logistic model: report/deleteDataRelationModel({modelId}) -> DELETE /api/v1/g/stats/dataRelation/deleteModel?modelId=..., axios style (payload object is the query params; resolves data, rejects when code!=0). Logistic curve detail: report/getDataRelationLogistic(payload) -> axios POST /api/v1/g/stats/dataRelation/logistic body {data:{modelId,index,x:<variable col>,filters:[filters],scale:100,tableId,colorSplit:[cols]}}; returns {scatter:[{x,y,colorKey}],curve,label:…"
 },
 {
  "key": "time_dependency",
  "title": "Time Dependency",
  "section": "Explore",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/timeDependency/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "response column names"
   },
   "sortBy": {
    "type": "string",
    "required": true,
    "meaning": "time/order column name (first of 'Time' selection)"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "group-by columns"
   },
   "percentList": {
    "type": "number[]",
    "required": false,
    "default": [],
    "meaning": "custom box-plot percentiles (UI 'P5' -> 5)"
   }
  },
  "example": {
   "responses": [
    "Vth"
   ],
   "sortBy": "TestTime",
   "groupBy": [],
   "percentList": []
  },
  "response": "data = [{key:{group}, response, plottype (1 = box baseline/high/low, else heatmap), dataRelation:{count,nmiss,chi2,f,df,pValue,errorMessage}, abnormalRange, boxChartNode:{base|high|low:{statsData,pointsData}}, heatMapResponseList:[{key:{x,y},value}], errorMessage}]",
  "notes": ""
 },
 {
  "key": "z_test_one_sample",
  "title": "One-Sample z Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/oneSampleTest/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variable": {
    "type": "string",
    "required": true,
    "meaning": "numeric column name (Levels[0])"
   },
   "mu0": {
    "type": "number",
    "required": true,
    "default": 0,
    "meaning": "hypothesized mean μ₀"
   },
   "variance": {
    "type": "number",
    "required": true,
    "meaning": "known population variance σ² (>0). Presence of a non-zero variance is what makes it a z-test"
   },
   "significanceLevel": {
    "type": "number",
    "required": true,
    "default": 0.05,
    "meaning": "alpha, must be in (0,0.5)"
   },
   "alternativeHypothesis": {
    "type": "number",
    "required": true,
    "default": 0,
    "enum": {
     "0": "two-sided (≠)",
     "1": "greater (>)",
     "2": "less (<)"
    },
    "meaning": "alternative hypothesis (UI select value '0'/'1'/'2' passed through Number())"
   }
  },
  "example": {
   "variable": "Vth",
   "mu0": 0.5,
   "variance": 0.01,
   "significanceLevel": 0.05,
   "alternativeHypothesis": 0
  },
  "response": "{\"descriptiveStatistics\":\"{n, mean, stdDev, variance, seMean, mu0CI:{low,high}, varianceCI:{low,high}}\",\"meanTest\":\"{statisticsValue (Z), df, pvalue}\",\"varianceTest\":\"{statisticsValue (Chi-Square), df, pvalue}\"}",
  "notes": "Same component and endpoint as T-Test-OneSample; there is no test-type field. UI sends variance=Number(sigma2); UI hides df/varianceTest rows when sigma2 is set. Variable must be numeric (supportFilterTypes includes 2, type!=4). | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "t_test_one_sample",
  "title": "One-Sample t Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/oneSampleTest/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variable": {
    "type": "string",
    "required": true,
    "meaning": "numeric column name"
   },
   "mu0": {
    "type": "number",
    "required": true,
    "default": 0,
    "meaning": "hypothesized mean μ₀"
   },
   "variance": {
    "type": "number|null",
    "required": false,
    "default": null,
    "meaning": "leave empty: UI sends Number('') = 0 (sigma2 default ''); 0/empty => t-test"
   },
   "significanceLevel": {
    "type": "number",
    "required": true,
    "default": 0.05,
    "meaning": "alpha in (0,0.5)"
   },
   "alternativeHypothesis": {
    "type": "number",
    "required": true,
    "default": 0,
    "enum": {
     "0": "two-sided (≠)",
     "1": "greater (>)",
     "2": "less (<)"
    },
    "meaning": "alternative hypothesis (UI select value '0'/'1'/'2' passed through Number())"
   }
  },
  "example": {
   "variable": "Vth",
   "mu0": 0.5,
   "variance": 0,
   "significanceLevel": 0.05,
   "alternativeHypothesis": 0
  },
  "response": "{\"descriptiveStatistics\":\"{n, mean, stdDev, variance, seMean, mu0CI:{low,high}, varianceCI}\",\"meanTest\":\"{statisticsValue (t), df, pvalue}\",\"varianceTest\":\"{statisticsValue, df, pvalue} (UI hides when no sigma2)\"}",
  "notes": "Auxiliary chart call: report/getTDistributionData ({data} -> Promise<axios response>, res.data={code,data}) POST /api/v1/g/stats/oneSampleTest/tDistribution with {tableId, multiFilters:[filters], variable, npts:100, testMean:mu0, alpha:significanceLevel, alternative:'two-sided'|'greater'|'less'} - t-distribution curve for the plot only. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "t_test_two_sample",
  "title": "Two-Sample t Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/twoSampleTest/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variable": {
    "type": "string",
    "required": true,
    "meaning": "numeric response column (Levels[0], UI label 'Variable')"
   },
   "factor": {
    "type": "string",
    "required": true,
    "meaning": "grouping column with 2 levels (Response[0], UI label 'Factor')"
   },
   "differenceOfMean": {
    "type": "number",
    "required": true,
    "default": 0,
    "meaning": "hypothesized μ₁-μ₂"
   },
   "varianceRatio": {
    "type": "number",
    "required": false,
    "default": 1,
    "meaning": "σ₁²/σ₂² (>0); when set/non-zero the variance-ratio (F) tables are shown"
   },
   "significanceLevel": {
    "type": "number",
    "required": true,
    "meaning": "alpha in (0,0.5); UI default is empty so caller must supply e.g. 0.05"
   },
   "alternativeHypothesis": {
    "type": "number",
    "required": true,
    "default": 0,
    "enum": {
     "0": "two-sided (≠)",
     "1": "greater (>)",
     "2": "less (<)"
    },
    "meaning": "alternative hypothesis (UI select value '0'/'1'/'2' passed through Number())"
   }
  },
  "example": {
   "variable": "Vth",
   "factor": "Lot",
   "differenceOfMean": 0,
   "varianceRatio": 1,
   "significanceLevel": 0.05,
   "alternativeHypothesis": 0
  },
  "response": "{\"descriptiveStatistics\":\"[{sample, n, mean, stdDev, variance, seMean}]\",\"DFTestObj\":\"{statsValueOfMeanTest (T), dfOfMeanTest, pvalueOfMeanTest}\",\"EstimationForDFObj\":\"{differenceOfMean, meanDiffCI}\",\"varianceTestObj\":\"{statsValueOfVarTest (F), df1OfVarTest, df2OfVarTest, pvalueOfVarTest}\",\"EstimationForVRObj\":\"{varianceRatio, varRatioCI}\"}",
  "notes": "Same component/endpoint as F-Test; the only difference is which result tables the UI displays (T-test hides nothing when varianceRatio set; F-Test hides DFTestObj/EstimationForDFObj). | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "f_test_two_sample",
  "title": "Two-Sample F Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/twoSampleTest/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variable": {
    "type": "string",
    "required": true,
    "meaning": "numeric column"
   },
   "factor": {
    "type": "string",
    "required": true,
    "meaning": "2-level grouping column"
   },
   "differenceOfMean": {
    "type": "number",
    "required": false,
    "default": 0,
    "meaning": "ignored for F test (UI still sends Number(value))"
   },
   "varianceRatio": {
    "type": "number",
    "required": true,
    "default": 1,
    "meaning": "hypothesized σ₁²/σ₂² (>0)"
   },
   "significanceLevel": {
    "type": "number",
    "required": true,
    "meaning": "alpha in (0,0.5)"
   },
   "alternativeHypothesis": {
    "type": "number",
    "required": true,
    "default": 0,
    "enum": {
     "0": "two-sided (≠)",
     "1": "greater (>)",
     "2": "less (<)"
    },
    "meaning": "alternative hypothesis (UI select value '0'/'1'/'2' passed through Number())"
   }
  },
  "example": {
   "variable": "Vth",
   "factor": "Lot",
   "differenceOfMean": 0,
   "varianceRatio": 1,
   "significanceLevel": 0.05,
   "alternativeHypothesis": 0
  },
  "response": "{\"descriptiveStatistics\":\"[{sample,n,mean,stdDev,variance,seMean}]\",\"varianceTestObj\":\"{statsValueOfVarTest, df1OfVarTest, df2OfVarTest, pvalueOfVarTest}\",\"EstimationForVRObj\":\"{varianceRatio, varRatioCI}\"}",
  "notes": "No test-type enum: F vs t is purely a UI display choice over the same response. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "paired_t_test",
  "title": "Paired t Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/pairedTTest/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[2]",
    "required": true,
    "meaning": "exactly two numeric paired columns (Levels, 'Paired Variables')"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "optional group-by columns; one result row per group"
   },
   "confidence": {
    "type": "number",
    "required": true,
    "default": 0.95,
    "meaning": "confidence level as fraction: UI sends Number(ConfidenceLevel+'e-2') (95 -> 0.95)"
   },
   "alternative": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": {
     "1": "two-sided",
     "2": "greater",
     "3": "less"
    },
    "meaning": "alternative hypothesis"
   }
  },
  "example": {
   "variables": [
    "Before",
    "After"
   ],
   "groupBy": [],
   "confidence": 0.95,
   "alternative": 1
  },
  "response": "{\"data[]\":\"{key:{groupCol:value}, n, mean1, mean2, std1, std2, diff, seDiff, lcl, ucl, statistic, df, pvalue}\"}",
  "notes": "UI alternative select is '0'/'1'/'2' and is sent as value+1. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "wilcoxon_signed_rank",
  "title": "Wilcoxon Signed-Rank Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/wilcoxon/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[2]",
    "required": true,
    "meaning": "two numeric paired columns"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "group-by columns"
   },
   "confidence": {
    "type": "number",
    "required": true,
    "default": 0.95,
    "meaning": "fraction (UI ConfidenceLevel 95 -> 0.95)"
   },
   "alternative": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": {
     "1": "two-sided",
     "2": "greater",
     "3": "less"
    },
    "meaning": "alternative hypothesis"
   },
   "method": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": {
     "1": "Auto",
     "2": "Normal Approximation",
     "3": "Exact"
    },
    "meaning": "estimation method"
   },
   "correction": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "continuity correction"
   },
   "zeroMethod": {
    "type": "number",
    "required": true,
    "default": 1,
    "meaning": "zero-difference handling; UI always sends 1"
   }
  },
  "example": {
   "variables": [
    "Before",
    "After"
   ],
   "groupBy": [],
   "confidence": 0.95,
   "alternative": 1,
   "method": 1,
   "correction": false,
   "zeroMethod": 1
  },
  "response": "{\"data[]\":\"{key, ntotal, nmiss, meanx, meany, stdx, stdy, diff, seDiff, lcl, ucl, statistic, df, pvalue}\"}",
  "notes": "Form stored in sheet as signedRankTestForm. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "mann_whitney_u",
  "title": "Mann-Whitney U Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/mannWhitneyU/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric response columns (one result row per variable)"
   },
   "groupBy": {
    "type": "string[1]",
    "required": true,
    "meaning": "single 2-level grouping column (UI 'Group by', single select)"
   },
   "groupA": {
    "type": "string",
    "required": true,
    "meaning": "which level of the group column is group A (other level is B)"
   },
   "alternative": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": {
     "1": "two-sided",
     "2": "greater",
     "3": "less"
    },
    "meaning": "alternative hypothesis"
   },
   "method": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": {
     "1": "Auto",
     "2": "Normal Approximation",
     "3": "Exact"
    },
    "meaning": "estimation method"
   },
   "correction": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "continuity correction"
   }
  },
  "example": {
   "groupBy": [
    "Lot"
   ],
   "variables": [
    "Vth",
    "Idsat"
   ],
   "correction": false,
   "method": 1,
   "alternative": 1,
   "groupA": "LOT1"
  },
  "response": "{\"data[]\":\"{key, n, nmiss, na, nb, meanA, meanB, stdA, stdB, medianA, medianB, rankSumA, rankSumB, statistic, pvalue, mean, stderr}\"}",
  "notes": "Form stored as mannWhitneyTestForm. groupA candidates come from distinct values of the groupBy column. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "kruskal_wallis",
  "title": "Kruskal-Wallis H Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/kruskaWallis/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric response columns"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "factor (grouping) columns"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split columns"
   }
  },
  "example": {
   "responses": [
    "Vth"
   ],
   "variables": [
    "Lot"
   ],
   "groupBy": []
  },
  "response": "{\"data[]\":\"{key, factorVal, responseVal, h, pvalue, dof, n, nmiss}\"}",
  "notes": "Panel (shared DragSelect for anova/anovaNew/kwTest/multiSampleVariance): Responses = numeric columns, Variables = category/time factor columns, Group by = category columns. One result row per (response, variable[, group]). No removeEmptyCategory for kwTest. filters is the flat gd() array (not wrapped). | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "friedman",
  "title": "Friedman Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/friedman/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric columns = treatments (wide format, each row is a block)"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "group-by columns"
   },
   "correction": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "continuity correction"
   }
  },
  "example": {
   "groupBy": [],
   "variables": [
    "T1",
    "T2",
    "T3"
   ],
   "correction": false
  },
  "response": "{\"data[]\":\"{key, mean[], varn[], varnmiss[], stderr[] (arrays aligned with variables), statistic, pvalue, message}\"}",
  "notes": "Wide-format interpretation of variables inferred from the response shape (per-variable arrays). | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "multi_sample_variance",
  "title": "Multi-Sample Variance Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/variancetest/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric response columns"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "factor columns"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split columns"
   },
   "removeEmptyCategory": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "exclude empty category (anovaForm.excludeEmptyCategory)"
   },
   "method": {
    "type": "number[]",
    "required": true,
    "default": [
     2
    ],
    "enum": {
     "1": "Bartlett's Test (assume normal)",
     "2": "Levene Test"
    },
    "meaning": "array with one method id"
   },
   "significanceLevel": {
    "type": "number",
    "required": true,
    "default": 0.05,
    "meaning": "alpha"
   }
  },
  "example": {
   "responses": [
    "Vth"
   ],
   "variables": [
    "Lot"
   ],
   "groupBy": [],
   "removeEmptyCategory": false,
   "method": [
    2
   ],
   "significanceLevel": 0.05
  },
  "response": "{\"data[]\":\"{key, variable, response, n, mean, varianceTestRes:[{df1, df2, statistic, pvalue}], descInfo, errorMessage}\"}",
  "notes": "Panel (shared DragSelect for anova/anovaNew/kwTest/multiSampleVariance): Responses = numeric columns, Variables = category/time factor columns, Group by = category columns. One result row per (response, variable[, group]). | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "one_way_anova",
  "title": "One-Way ANOVA",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/anova/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric response columns"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "factor columns"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split columns"
   },
   "descInfo": {
    "type": "boolean",
    "required": true,
    "default": true,
    "meaning": "return descriptive stats per level"
   },
   "removeEmptyCategory": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "exclude empty category"
   },
   "significanceLevel": {
    "type": "number",
    "required": true,
    "default": 0.05,
    "meaning": "alpha"
   },
   "method": {
    "type": "string",
    "required": true,
    "default": "Anova",
    "enum": [
     "Anova",
     "Welch"
    ],
    "meaning": "Anova = assume equal variances; Welch otherwise"
   }
  },
  "example": {
   "responses": [
    "Vth"
   ],
   "variables": [
    "Lot"
   ],
   "groupBy": [],
   "descInfo": true,
   "removeEmptyCategory": false,
   "significanceLevel": 0.05,
   "method": "Anova"
  },
  "response": "{\"data[]\":\"{key, variable, response, count, df, df2, fvalue, pvalue, ssr, sse, mean, pooledStd, descInfo, errorMessage}\"}",
  "notes": "Panel (shared DragSelect for anova/anovaNew/kwTest/multiSampleVariance): Responses = numeric columns, Variables = category/time factor columns, Group by = category columns. One result row per (response, variable[, group]). Legacy menu value 'anova' uses the same action without descInfo/method (removeEmptyCategory only). Follow-up post-hoc: see one_way_anova_pairwise. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "one_way_anova_pairwise",
  "title": "One-Way ANOVA - Pairwise Comparisons (post-hoc)",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/pairwiseComparison/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[1]",
    "required": true,
    "meaning": "the factor column of the selected ANOVA row"
   },
   "responses": {
    "type": "string[1]",
    "required": true,
    "meaning": "the response column of the selected ANOVA row"
   },
   "postHocMethod": {
    "type": "string",
    "required": true,
    "default": "tukey",
    "enum": [
     "tukey",
     "dunnett"
    ],
    "meaning": "Tukey's HSD or Dunnett's test"
   },
   "control": {
    "type": "string|number",
    "required": false,
    "meaning": "control level, only for dunnett (number if factor column is numeric)"
   }
  },
  "example": {
   "variables": [
    "Lot"
   ],
   "responses": [
    "Vth"
   ],
   "postHocMethod": "tukey"
  },
  "response": "{\"data[0]\":\"{groupInfo:{level: groupLetters}, multiComparisonRes:[{lvl1, lvl2, meandiff, se, tstatistic, pvalue, ci:[low,high], ...}]}\"}",
  "notes": "Run per selected ANOVA result row; UI adds category filters for the selected row's group-by values to the filter group. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "multi_way_anova",
  "title": "Multi-Way ANOVA",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/twoWayAnova2/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "variables": {
    "type": "array<term>",
    "required": true,
    "meaning": "model terms from the model-term builder: {vars:[col,...], powers:[1,...], group:[], levels:[]}; main effect = {vars:['A'],powers:[1],group:[],levels:[]}, interaction A*B = {vars:['A','B'],powers:[1,1],group:[],levels:[]}"
   },
   "response": {
    "type": "string",
    "required": true,
    "meaning": "single numeric response column (Response[0])"
   }
  },
  "example": {
   "variables": [
    {
     "vars": [
      "Temp"
     ],
     "powers": [
      1
     ],
     "group": [],
     "levels": []
    },
    {
     "vars": [
      "Lot"
     ],
     "powers": [
      1
     ],
     "group": [],
     "levels": []
    },
    {
     "vars": [
      "Lot",
      "Temp"
     ],
     "powers": [
      1,
      1
     ],
     "group": [],
     "levels": []
    }
   ],
   "response": "Vth"
  },
  "response": "{\"analysis\":\"column-oriented table {source:[...], df, ss, ms, f, ...} (keys are column names, values arrays)\",\"effect\":\"column-oriented effect test table incl. 'Residual' row\",\"residualsPlot\":\"residual vs predicted data\",\"fullModel\":\"model object (feed to interaction call)\",\"faInfo\":\"{factor:{type (1=continuous), levels}}\"}",
  "notes": "Term objects are what modelTerms.getTerms() returns (not plain strings) - inferred from the term builder code, not observed on the wire. Follow-up chart call chart/getAnovaInteraction ({data} -> Promise<axios response>) POST /api/v1/g/stats/anovaInteraction/run with {response, fullModel, faInfo, effect, point:{factor: midpoint or first level}} for interaction plots. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "chi_square",
  "title": "Chi-Square Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/cmh/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "categorical response columns"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "categorical variable columns"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split columns"
   },
   "method": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": {
     "1": "Chi-Square",
     "2": "Fisher's Exact",
     "3": "Cochran-Mantel-Haenszel",
     "4": "Likelihood Ratio"
    },
    "meaning": "contingency test (all four menu items share this endpoint)"
   },
   "weight": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "weight column (Step[0]) or ''"
   },
   "dropna": {
    "type": "boolean",
    "required": false,
    "default": true,
    "meaning": "drop empty categories (UI isEmptyFiltered)"
   },
   "correction": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "Yates continuity correction; only honoured when method=1"
   },
   "freq": {
    "type": "string|null",
    "required": false,
    "default": null,
    "meaning": "frequency/count column (Freq[0]); sent only for method 1"
   }
  },
  "example": {
   "responses": [
    "Bin"
   ],
   "variables": [
    "Lot"
   ],
   "groupBy": [],
   "method": 1,
   "weight": "",
   "dropna": true,
   "correction": false,
   "freq": null
  },
  "response": "{\"data[]\":\"{keys:{groupCol:value}, variable, response, count, nmiss, k2, statistic, df, pValue, odds (CMH), errorMessages}\"}",
  "notes": "All of K21/K22/K23/K24 use one component (k2Methods selects the test). Contingency-table counts for the chart come from separate chart/crossTable calls, not needed for the statistic. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "fisher_exact",
  "title": "Fisher's Exact Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/cmh/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "categorical response columns"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "categorical variable columns"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split columns"
   },
   "method": {
    "type": "number",
    "required": true,
    "default": 2,
    "enum": {
     "1": "Chi-Square",
     "2": "Fisher's Exact",
     "3": "Cochran-Mantel-Haenszel",
     "4": "Likelihood Ratio"
    },
    "meaning": "contingency test (all four menu items share this endpoint)"
   },
   "weight": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "weight column (Step[0]) or ''"
   },
   "dropna": {
    "type": "boolean",
    "required": false,
    "default": true,
    "meaning": "drop empty categories (UI isEmptyFiltered)"
   },
   "correction": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "Yates continuity correction; only honoured when method=1"
   }
  },
  "example": {
   "responses": [
    "Bin"
   ],
   "variables": [
    "Lot"
   ],
   "groupBy": [],
   "method": 2,
   "weight": "",
   "dropna": true,
   "correction": false
  },
  "response": "{\"data[]\":\"{keys:{groupCol:value}, variable, response, count, nmiss, k2, statistic, df, pValue, odds (CMH), errorMessages}\"}",
  "notes": "All of K21/K22/K23/K24 use one component (k2Methods selects the test). Contingency-table counts for the chart come from separate chart/crossTable calls, not needed for the statistic. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "likelihood_ratio",
  "title": "Likelihood Ratio Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/cmh/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "categorical response columns"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "categorical variable columns"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split columns"
   },
   "method": {
    "type": "number",
    "required": true,
    "default": 4,
    "enum": {
     "1": "Chi-Square",
     "2": "Fisher's Exact",
     "3": "Cochran-Mantel-Haenszel",
     "4": "Likelihood Ratio"
    },
    "meaning": "contingency test (all four menu items share this endpoint)"
   },
   "weight": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "weight column (Step[0]) or ''"
   },
   "dropna": {
    "type": "boolean",
    "required": false,
    "default": true,
    "meaning": "drop empty categories (UI isEmptyFiltered)"
   },
   "correction": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "Yates continuity correction; only honoured when method=1"
   }
  },
  "example": {
   "responses": [
    "Bin"
   ],
   "variables": [
    "Lot"
   ],
   "groupBy": [],
   "method": 4,
   "weight": "",
   "dropna": true,
   "correction": false
  },
  "response": "{\"data[]\":\"{keys:{groupCol:value}, variable, response, count, nmiss, k2, statistic, df, pValue, odds (CMH), errorMessages}\"}",
  "notes": "All of K21/K22/K23/K24 use one component (k2Methods selects the test). Contingency-table counts for the chart come from separate chart/crossTable calls, not needed for the statistic. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "cmh",
  "title": "Cochran-Mantel-Haenszel Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/cmh/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "categorical response columns"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "categorical variable columns"
   },
   "groupBy": {
    "type": "string[]",
    "required": true,
    "default": [],
    "meaning": "stratification column(s) - REQUIRED for CMH"
   },
   "method": {
    "type": "number",
    "required": true,
    "default": 3,
    "enum": {
     "1": "Chi-Square",
     "2": "Fisher's Exact",
     "3": "Cochran-Mantel-Haenszel",
     "4": "Likelihood Ratio"
    },
    "meaning": "contingency test (all four menu items share this endpoint)"
   },
   "weight": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "weight column (Step[0]) or ''"
   },
   "dropna": {
    "type": "boolean",
    "required": false,
    "default": true,
    "meaning": "drop empty categories (UI isEmptyFiltered)"
   },
   "correction": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "Yates continuity correction; only honoured when method=1"
   }
  },
  "example": {
   "responses": [
    "Bin"
   ],
   "variables": [
    "Lot"
   ],
   "groupBy": [
    "Wafer"
   ],
   "method": 3,
   "weight": "",
   "dropna": true,
   "correction": false
  },
  "response": "{\"data[]\":\"{keys:{groupCol:value}, variable, response, count, nmiss, k2, statistic, df, pValue, odds (CMH), errorMessages}\"}",
  "notes": "All of K21/K22/K23/K24 use one component (k2Methods selects the test). Contingency-table counts for the chart come from separate chart/crossTable calls, not needed for the statistic. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "normality_test",
  "title": "Normality Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/normality/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric columns"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "group-by columns"
   },
   "method": {
    "type": "number[]",
    "required": true,
    "default": [
     1,
     2
    ],
    "enum": {
     "1": "Shapiro-Wilk",
     "2": "Anderson-Darling",
     "3": "Kolmogorov-Smirnov"
    },
    "meaning": "tests to run"
   },
   "outFilter": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "'Testing without outliers'"
   },
   "k": {
    "type": "number",
    "required": false,
    "meaning": "outlier fence multiplier used when outFilter=true (default not visible; likely 1.5)"
   }
  },
  "example": {
   "groupBy": [],
   "variables": [
    "Vth"
   ],
   "method": [
    1,
    2,
    3
   ],
   "outFilter": false
  },
  "response": "{\"data[]\":\"{key, variable, n, mean, std, testRes:{1:{statistic,pvalue},2:{statistic,pvalue},3:{statistic,pvalue}}, cdf}\"}",
  "notes": "significanceLevel (default 0.05) is only used client-side for colouring; not sent. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "proportion_one_sample",
  "title": "One-Sample Proportion Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/proportionOne/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variable": {
    "type": "string",
    "required": true,
    "meaning": "column holding outcomes (any type)"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "group-by columns"
   },
   "event": {
    "type": "string",
    "required": true,
    "meaning": "value of variable that counts as the event (event of interest)"
   },
   "p0": {
    "type": "number",
    "required": true,
    "default": 0.5,
    "meaning": "hypothesized proportion [0,1]"
   },
   "alternative": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": {
     "1": "two-sided",
     "2": "greater",
     "3": "less"
    },
    "meaning": "alternative hypothesis"
   },
   "confidence": {
    "type": "number",
    "required": true,
    "default": 0.95,
    "meaning": "fraction (UI percent 95 -> 0.95)"
   },
   "freq": {
    "type": "string|null",
    "required": false,
    "default": null,
    "meaning": "frequency/count column"
   }
  },
  "example": {
   "variable": "PassFail",
   "groupBy": [],
   "event": "FAIL",
   "p0": 0.05,
   "alternative": 1,
   "confidence": 0.95,
   "freq": null
  },
  "response": "{\"data[]\":\"{variable, count, event, eventCount, proportion, ci, statistic, pvalue} (+ group keys)\"}",
  "notes": "UI default ProportionParams.alternative is 0 but the select options are 1/2/3; send 1 for two-sided. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "proportion_two_sample",
  "title": "Two-Sample Proportion Test",
  "section": "Hypothesis Tests",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/proportionTwo/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variable": {
    "type": "string",
    "required": true,
    "meaning": "outcome column"
   },
   "group": {
    "type": "string",
    "required": true,
    "meaning": "2-level sample/group column (GroupBy[0])"
   },
   "event": {
    "type": "string",
    "required": true,
    "meaning": "event value of variable"
   },
   "confidence": {
    "type": "number",
    "required": true,
    "default": 0.95,
    "meaning": "fraction"
   },
   "alternative": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": {
     "1": "two-sided",
     "2": "greater",
     "3": "less"
    },
    "meaning": "alternative hypothesis"
   },
   "pDiff": {
    "type": "number",
    "required": true,
    "default": 0,
    "meaning": "hypothesized difference p1-p2"
   },
   "freq": {
    "type": "string|null",
    "required": false,
    "default": null,
    "meaning": "frequency column"
   }
  },
  "example": {
   "variable": "PassFail",
   "group": "Lot",
   "event": "FAIL",
   "confidence": 0.95,
   "alternative": 1,
   "pDiff": 0,
   "freq": null
  },
  "response": "{\"descriptiveStatistics\":\"[{groups, count, event, eventCount, proportion}]\",\"testOfDifference\":\"{difference, se, ci, statistic (Z), pvalue}\"}",
  "notes": "Request payload seen in full; exact response nesting (array vs object per table) inferred from table column definitions. | sheet: UI creates a sheet (sheet/add) when the menu item is chosen; this call only computes and returns numbers"
 },
 {
  "key": "linear_regression",
  "title": "Linear Regression",
  "section": "Modeling",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/linearRegression/fit2",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "variables": {
    "type": "array<term>",
    "required": true,
    "meaning": "X model effects (splitObj.Levels) as model term object {vars:[colName], powers:[1], group:[], levels:[]} (interaction: vars:[A,B], powers:[1,1]; quadratic: vars:[A], powers:[2])"
   },
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "Y column names (one model per response)"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "group-by column names (separate fit per group)"
   },
   "standardize": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "standardize variables"
   },
   "confidence": {
    "type": "number",
    "required": false,
    "default": 0.95,
    "meaning": "confidence level as fraction (UI % / 100)"
   },
   "includeIntercept": {
    "type": "boolean",
    "required": false,
    "default": true
   },
   "options": {
    "type": "object",
    "required": true,
    "default": {},
    "meaning": "{} for plain OLS; regularization: {method:'lasso'|'ridge'|'elasticNet', lamb:number, l1Ratio:number}; stepwise: {criterion:'bic'|'aicc'|'pvalue', pin:number|null, pout:number|null, direction:'forward'|'backward'|'both', lockedX:[termName], maxIter:100}"
   },
   "variableSelection": {
    "type": "string",
    "required": false,
    "enum": [
     "regularization",
     "stepwise"
    ],
    "meaning": "omit for plain OLS"
   },
   "effectHierarchy": {
    "type": "boolean",
    "required": false,
    "default": true,
    "meaning": "stepwise only"
   },
   "displayNameColumn": {
    "type": "object",
    "required": false,
    "meaning": "map displayName -> column name for all table columns (UI always sends)"
   }
  },
  "example": {
   "variables": [
    {
     "vars": [
      "X1"
     ],
     "powers": [
      1
     ],
     "group": [],
     "levels": []
    },
    {
     "vars": [
      "X2"
     ],
     "powers": [
      1
     ],
     "group": [],
     "levels": []
    }
   ],
   "responses": [
    "Y"
   ],
   "groupBy": [],
   "standardize": false,
   "confidence": 0.95,
   "includeIntercept": true,
   "options": {},
   "displayNameColumn": {
    "X1": "X1",
    "X2": "X2",
    "Y": "Y"
   }
  },
  "response": "data = {modelConfig, indicator, fittingRes:[{key:{groupCol:value}, response, summary:{n,nmiss,mean,std,mse,aicc,bic,r2,r2Adj,f,pvalue}, paraEs (parameter estimates), plotdata}]}",
  "notes": "Payload built in getSelectedTableData (common.js@~1016654). Defaults from regressionForm: regularizationOrStepwise 0=none,1=regularization,2=stepwise; regression table lambdas lasso 1.0/ratio 1.0, ridge 1.0/0.0, elasticNet 1.0/0.1; Direction 1=forward,2=backward,3=both; filters special-case: [[{type:'row_id',rows:[-1]}]] replaced by [{type:'row_id',rows:[]}]. | sheet: UI menu creates a 'regression' sheet (sheet/add); the fit call only computes. 'Save formula/model' buttons separately add columns…"
 },
 {
  "key": "generalized_linear_model",
  "title": "Generalized Linear Model",
  "section": "Modeling",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/genlinemodel/run/",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "responses": {
    "type": "string[]",
    "required": true,
    "meaning": "Y column names"
   },
   "variables": {
    "type": "array<term>",
    "required": true,
    "meaning": "model terms (GLMForm.variables) as model term object {vars:[colName], powers:[1], group:[], levels:[]} (interaction: vars:[A,B], powers:[1,1]; quadratic: vars:[A], powers:[2])"
   },
   "weight": {
    "type": "string|undefined",
    "required": false,
    "meaning": "weight column name (single)"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "group-by columns"
   },
   "family": {
    "type": "string",
    "required": true,
    "default": "normal",
    "enum": [
     "normal",
     "binomial",
     "poisson",
     "exponential",
     "gamma"
    ]
   },
   "link": {
    "type": "string",
    "required": true,
    "default": "identity",
    "enum": [
     "identity",
     "log",
     "logit",
     "probit",
     "reciprocal",
     "power",
     "cloglog"
    ],
    "meaning": "allowed per family: normal{identity,log,reciprocal,power}, binomial{logit,probit,cloglog}, poisson{identity,log}, gamma/exponential{identity,log,reciprocal}"
   },
   "power": {
    "type": "number",
    "required": false,
    "default": 1,
    "meaning": "power for link='power'"
   },
   "confidence": {
    "type": "number",
    "required": false,
    "default": 0.95
   }
  },
  "example": {
   "responses": [
    "Y"
   ],
   "variables": [
    {
     "vars": [
      "X1"
     ],
     "powers": [
      1
     ],
     "group": [],
     "levels": []
    }
   ],
   "groupBy": [],
   "family": "poisson",
   "link": "log",
   "power": 1,
   "confidence": 0.95
  },
  "response": "data = array of per-response/group results [{response, key:{group values}, summary:{n,nmiss,loglike,...}, ...effect/estimate/model/fit tables}]",
  "notes": "Component common.js@~4755620. chart/glmFit (/stats/genlinemodel2/run/) is used by the DOE Modeling sheet (chartType 'glm', isGLM) not by this menu item; chart/getDoeOptData path for non-GLM DOE modeling. | sheet: UI creates a 'generalizedLinearModel' sheet; call only computes."
 },
 {
  "key": "decision_tree_regression",
  "title": "Decision Tree (DT) - Regression",
  "section": "Modeling",
  "status": "verified",
  "endpoint": "/api/v1/g/decision/tree/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "decisionModel": {
    "type": "integer",
    "required": true,
    "enum": [
     1,
     2
    ],
    "meaning": "1=classification, 2=regression (use 2)"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "feature column names"
   },
   "response": {
    "type": "string",
    "required": true,
    "meaning": "target column name (numeric)"
   },
   "sampleWeight": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "weight column name or undefined"
   },
   "fraction": {
    "type": "number",
    "required": false,
    "default": 0.3,
    "meaning": "validation fraction"
   },
   "criterion": {
    "type": "string",
    "required": false,
    "default": "mse",
    "enum": [
     "mse",
     "mae"
    ]
   },
   "maxDepth": {
    "type": "integer",
    "required": false,
    "default": 10
   },
   "minSamplesLeaf": {
    "type": "integer",
    "required": false,
    "default": 1
   },
   "minSamplesSplit": {
    "type": "integer",
    "required": false,
    "default": 2
   },
   "maxFeatures": {
    "type": "integer",
    "required": false,
    "default": "max(min(5,nVars),ceil(sqrt(nVars)))"
   },
   "minImpurityDecrease": {
    "type": "number",
    "required": false,
    "default": 0
   },
   "maxLeafNodes": {
    "type": "null",
    "required": false,
    "default": null
   },
   "classWeight": {
    "type": "string",
    "required": false,
    "default": "",
    "enum": [
     ""
    ]
   },
   "ccpAlpha": {
    "type": "number",
    "required": false,
    "default": 0,
    "meaning": "cost-complexity pruning alpha"
   },
   "sheetId": {
    "type": "string",
    "required": false,
    "meaning": "UI sends plotId for regressiontree only"
   }
  },
  "example": {
   "decisionModel": 2,
   "variables": [
    "X1",
    "X2",
    "X3"
   ],
   "response": "Y",
   "sampleWeight": "",
   "fraction": 0.3,
   "criterion": "mse",
   "maxDepth": 10,
   "minSamplesLeaf": 1,
   "minSamplesSplit": 2,
   "maxFeatures": 3,
   "minImpurityDecrease": 0,
   "maxLeafNodes": null,
   "classWeight": "",
   "ccpAlpha": 0
  },
  "response": "data = {modelConfig, modelSummary (train/test indicator rows), featureImportances {varIndex: importance}, samples, testScore, trainScore, stats}",
  "notes": "Shared component common.js@~870767; tree vs forest chosen by chartType (isTree), regression vs classification by chartType (isRegression -> decisionModel 2/1, criterion and classWeight). Same switch for both actions. | sheet: UI creates a 'regressiontree' sheet; call only computes (save model/formula separate)."
 },
 {
  "key": "random_forest_regression",
  "title": "Random Forest (RF) - Regression",
  "section": "Modeling",
  "status": "verified",
  "endpoint": "/api/v1/g/decision/forest/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "decisionModel": {
    "type": "integer",
    "required": true,
    "enum": [
     1,
     2
    ],
    "meaning": "1=classification, 2=regression (use 2)"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "feature column names"
   },
   "response": {
    "type": "string",
    "required": true,
    "meaning": "target column name (numeric)"
   },
   "sampleWeight": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "weight column name or undefined"
   },
   "fraction": {
    "type": "number",
    "required": false,
    "default": 0.3,
    "meaning": "validation fraction"
   },
   "criterion": {
    "type": "string",
    "required": false,
    "default": "mse",
    "enum": [
     "mse",
     "mae"
    ]
   },
   "maxDepth": {
    "type": "integer",
    "required": false,
    "default": 10
   },
   "minSamplesLeaf": {
    "type": "integer",
    "required": false,
    "default": 1
   },
   "minSamplesSplit": {
    "type": "integer",
    "required": false,
    "default": 2
   },
   "maxFeatures": {
    "type": "integer",
    "required": false,
    "default": "max(min(5,nVars),ceil(sqrt(nVars)))"
   },
   "minImpurityDecrease": {
    "type": "number",
    "required": false,
    "default": 0
   },
   "maxLeafNodes": {
    "type": "null",
    "required": false,
    "default": null
   },
   "classWeight": {
    "type": "string",
    "required": false,
    "default": "",
    "enum": [
     ""
    ]
   },
   "nTrees": {
    "type": "integer",
    "required": false,
    "default": 10
   },
   "maxSamples": {
    "type": "number",
    "required": false,
    "default": "max(min(nRows,1000), nRows/(2*nTrees))"
   },
   "bootstrap": {
    "type": "boolean",
    "required": false,
    "default": false
   }
  },
  "example": {
   "decisionModel": 2,
   "variables": [
    "X1",
    "X2",
    "X3"
   ],
   "response": "Y",
   "sampleWeight": "",
   "fraction": 0.3,
   "criterion": "mse",
   "maxDepth": 10,
   "minSamplesLeaf": 1,
   "minSamplesSplit": 2,
   "maxFeatures": 3,
   "minImpurityDecrease": 0,
   "maxLeafNodes": null,
   "classWeight": "",
   "nTrees": 10,
   "maxSamples": 1000,
   "bootstrap": false
  },
  "response": "data = {modelConfig, modelSummary (train/test indicator rows), featureImportances {varIndex: importance}, samples, testScore, trainScore, stats}",
  "notes": "Shared component common.js@~870767; tree vs forest chosen by chartType (isTree), regression vs classification by chartType (isRegression -> decisionModel 2/1, criterion and classWeight). Same switch for both actions. | sheet: UI creates a 'regressionforest' sheet; call only computes (save model/formula separate)."
 },
 {
  "key": "decision_tree_classification",
  "title": "Decision Tree (DT) - Classification",
  "section": "Modeling",
  "status": "verified",
  "endpoint": "/api/v1/g/decision/tree/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "decisionModel": {
    "type": "integer",
    "required": true,
    "enum": [
     1,
     2
    ],
    "meaning": "1=classification, 2=regression (use 1)"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "feature column names"
   },
   "response": {
    "type": "string",
    "required": true,
    "meaning": "target column name (categorical)"
   },
   "sampleWeight": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "always '' for classification"
   },
   "fraction": {
    "type": "number",
    "required": false,
    "default": 0.3,
    "meaning": "validation fraction"
   },
   "criterion": {
    "type": "string",
    "required": false,
    "default": "gini",
    "enum": [
     "gini",
     "entropy"
    ]
   },
   "maxDepth": {
    "type": "integer",
    "required": false,
    "default": 10
   },
   "minSamplesLeaf": {
    "type": "integer",
    "required": false,
    "default": 1
   },
   "minSamplesSplit": {
    "type": "integer",
    "required": false,
    "default": 2
   },
   "maxFeatures": {
    "type": "integer",
    "required": false,
    "default": "max(min(5,nVars),ceil(sqrt(nVars)))"
   },
   "minImpurityDecrease": {
    "type": "number",
    "required": false,
    "default": 0
   },
   "maxLeafNodes": {
    "type": "null",
    "required": false,
    "default": null
   },
   "classWeight": {
    "type": "string",
    "required": false,
    "default": "equal",
    "enum": [
     "equal",
     "balanced"
    ]
   },
   "ccpAlpha": {
    "type": "number",
    "required": false,
    "default": 0,
    "meaning": "cost-complexity pruning alpha"
   }
  },
  "example": {
   "decisionModel": 1,
   "variables": [
    "X1",
    "X2",
    "X3"
   ],
   "response": "Y",
   "sampleWeight": "",
   "fraction": 0.3,
   "criterion": "gini",
   "maxDepth": 10,
   "minSamplesLeaf": 1,
   "minSamplesSplit": 2,
   "maxFeatures": 3,
   "minImpurityDecrease": 0,
   "maxLeafNodes": null,
   "classWeight": "equal",
   "ccpAlpha": 0
  },
  "response": "data = {modelConfig, modelSummary (train/test indicator rows), featureImportances {varIndex: importance}, samples, testScore, trainScore, stats}",
  "notes": "Shared component common.js@~870767; tree vs forest chosen by chartType (isTree), regression vs classification by chartType (isRegression -> decisionModel 2/1, criterion and classWeight). Same switch for both actions. | sheet: UI creates a 'classictree' sheet; call only computes (save model/formula separate)."
 },
 {
  "key": "random_forest_classification",
  "title": "Random Forest (RF) - Classification",
  "section": "Modeling",
  "status": "verified",
  "endpoint": "/api/v1/g/decision/forest/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "decisionModel": {
    "type": "integer",
    "required": true,
    "enum": [
     1,
     2
    ],
    "meaning": "1=classification, 2=regression (use 1)"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "feature column names"
   },
   "response": {
    "type": "string",
    "required": true,
    "meaning": "target column name (categorical)"
   },
   "sampleWeight": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "always '' for classification"
   },
   "fraction": {
    "type": "number",
    "required": false,
    "default": 0.3,
    "meaning": "validation fraction"
   },
   "criterion": {
    "type": "string",
    "required": false,
    "default": "gini",
    "enum": [
     "gini",
     "entropy"
    ]
   },
   "maxDepth": {
    "type": "integer",
    "required": false,
    "default": 10
   },
   "minSamplesLeaf": {
    "type": "integer",
    "required": false,
    "default": 1
   },
   "minSamplesSplit": {
    "type": "integer",
    "required": false,
    "default": 2
   },
   "maxFeatures": {
    "type": "integer",
    "required": false,
    "default": "max(min(5,nVars),ceil(sqrt(nVars)))"
   },
   "minImpurityDecrease": {
    "type": "number",
    "required": false,
    "default": 0
   },
   "maxLeafNodes": {
    "type": "null",
    "required": false,
    "default": null
   },
   "classWeight": {
    "type": "string",
    "required": false,
    "default": "equal",
    "enum": [
     "equal",
     "balanced"
    ]
   },
   "nTrees": {
    "type": "integer",
    "required": false,
    "default": 10
   },
   "maxSamples": {
    "type": "number",
    "required": false,
    "default": "max(min(nRows,1000), nRows/(2*nTrees))"
   },
   "bootstrap": {
    "type": "boolean",
    "required": false,
    "default": false
   }
  },
  "example": {
   "decisionModel": 1,
   "variables": [
    "X1",
    "X2",
    "X3"
   ],
   "response": "Y",
   "sampleWeight": "",
   "fraction": 0.3,
   "criterion": "gini",
   "maxDepth": 10,
   "minSamplesLeaf": 1,
   "minSamplesSplit": 2,
   "maxFeatures": 3,
   "minImpurityDecrease": 0,
   "maxLeafNodes": null,
   "classWeight": "equal",
   "nTrees": 10,
   "maxSamples": 1000,
   "bootstrap": false
  },
  "response": "data = {modelConfig, modelSummary (train/test indicator rows), featureImportances {varIndex: importance}, samples, testScore, trainScore, stats}",
  "notes": "Shared component common.js@~870767; tree vs forest chosen by chartType (isTree), regression vs classification by chartType (isRegression -> decisionModel 2/1, criterion and classWeight). Same switch for both actions. | sheet: UI creates a 'classicforest' sheet; call only computes (save model/formula separate)."
 },
 {
  "key": "knn_regression",
  "title": "K-Nearest Neighbors - Regression",
  "section": "Modeling",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/KNN/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "modelType": {
    "type": "integer",
    "required": true,
    "enum": [
     1,
     2
    ],
    "meaning": "1=regression, 2=classification (note: opposite of decisionModel)"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "feature columns"
   },
   "response": {
    "type": "string",
    "required": true,
    "meaning": "target column"
   },
   "fraction": {
    "type": "number",
    "required": false,
    "default": 0.3,
    "meaning": "validation fraction"
   },
   "knownK": {
    "type": "integer|null",
    "required": false,
    "default": 3,
    "meaning": "fixed K (kType=1); null when searching range"
   },
   "rangeOfK": {
    "type": "[lower,upper]",
    "required": false,
    "default": [],
    "meaning": "K search range (kType=2), default [1,10] in form; [] when knownK set"
   }
  },
  "example": {
   "modelType": 1,
   "variables": [
    "X1",
    "X2"
   ],
   "response": "Y",
   "fraction": 0.3,
   "knownK": 3,
   "rangeOfK": []
  },
  "response": "data = {modelSummary, modelSelection:{train:{k:[],count,r2/sse or accuracy...}, test:{...}}, statistics, ...plot data}",
  "notes": "common.js@~6676124. isRegression = chartType==='KNN-regression'. | sheet: UI creates a KNN sheet; call only computes."
 },
 {
  "key": "knn_classification",
  "title": "K-Nearest Neighbors - Classification",
  "section": "Modeling",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/KNN/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "modelType": {
    "type": "integer",
    "required": true,
    "enum": [
     1,
     2
    ],
    "meaning": "1=regression, 2=classification (note: opposite of decisionModel)"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "feature columns"
   },
   "response": {
    "type": "string",
    "required": true,
    "meaning": "target column"
   },
   "fraction": {
    "type": "number",
    "required": false,
    "default": 0.3,
    "meaning": "validation fraction"
   },
   "knownK": {
    "type": "integer|null",
    "required": false,
    "default": 3,
    "meaning": "fixed K (kType=1); null when searching range"
   },
   "rangeOfK": {
    "type": "[lower,upper]",
    "required": false,
    "default": [],
    "meaning": "K search range (kType=2), default [1,10] in form; [] when knownK set"
   }
  },
  "example": {
   "modelType": 2,
   "variables": [
    "X1",
    "X2"
   ],
   "response": "Y",
   "fraction": 0.3,
   "knownK": 3,
   "rangeOfK": []
  },
  "response": "data = {modelSummary, modelSelection:{train:{k:[],count,r2/sse or accuracy...}, test:{...}}, statistics, ...plot data}",
  "notes": "common.js@~6676124. isRegression = chartType==='KNN-regression'. | sheet: UI creates a KNN sheet; call only computes."
 },
 {
  "key": "logistic_regression",
  "title": "Logistic Regression",
  "section": "Modeling",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/logisticRegression/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "response": {
    "type": "string",
    "required": true,
    "meaning": "categorical response column"
   },
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric predictor columns"
   },
   "classWeight": {
    "type": "string",
    "required": false,
    "default": "equal",
    "enum": [
     "equal",
     "balanced"
    ],
    "meaning": "UI form value 1->equal, 2->balanced"
   },
   "penalty": {
    "type": "string",
    "required": false,
    "default": "l2",
    "enum": [
     "l1",
     "l2"
    ]
   },
   "lamb": {
    "type": "number",
    "required": false,
    "default": 1,
    "meaning": "regularization lambda >=0"
   },
   "fraction": {
    "type": "number",
    "required": false,
    "default": 0,
    "meaning": "validation fraction [0,1)"
   }
  },
  "example": {
   "response": "Class",
   "variables": [
    "X1",
    "X2"
   ],
   "classWeight": "equal",
   "penalty": "l2",
   "lamb": 1,
   "fraction": 0
  },
  "response": "data = {models (coefficients per class), modelSummary:{train:{label,...confusion/ROC}, test:{...}}, plot data}",
  "notes": "Payload = {tableId, filters:[gd()], ...LogisticRegressionForm} with response/lamb/fraction/classWeight normalized (common.js@~6746421). chart/logisticFit (/stats/logisticRegression2/run) belongs to DOE modeling, not this menu. | sheet: UI creates a 'LogisticRegression' sheet; call only computes."
 },
 {
  "key": "kmeans",
  "title": "K-Means Clustering",
  "section": "Clustering",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/kMeans/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "features": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric variable columns (splitObj.Levels)"
   },
   "optimizeK": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "true when kType!=1 (search k in [lowerK,upperK])"
   },
   "k": {
    "type": "integer",
    "required": false,
    "default": 3
   },
   "metric": {
    "type": "string",
    "required": false,
    "default": "Euclidean",
    "enum": [
     "Euclidean"
    ],
    "meaning": "Manhattan/Cosine are shown but disabled"
   },
   "standardization": {
    "type": "boolean",
    "required": false,
    "default": true
   },
   "lowerK": {
    "type": "integer",
    "required": false,
    "default": 2
   },
   "upperK": {
    "type": "integer",
    "required": false,
    "default": 10
   }
  },
  "example": {
   "features": [
    "X1",
    "X2"
   ],
   "optimizeK": false,
   "k": 3,
   "metric": "Euclidean",
   "standardization": true,
   "lowerK": 2,
   "upperK": 10
  },
  "response": "data = {clusters:[...], modelConfig, indicator, ...cluster summaries/centroids}",
  "notes": "common.js@~6080712. filters NOT wrapped in an extra array here (unlike most analyses). | sheet: UI creates a 'kmeansNew' sheet; fit only computes. kmeansForm.saveNewColumn (default true) is not sent; cluster column saving is a separate step (likely report/addKmeans /table/column/kmeans/add)."
 },
 {
  "key": "dbscan",
  "title": "DBSCAN",
  "section": "Clustering",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/DBSCAN/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "features": {
    "type": "string[]",
    "required": true,
    "meaning": ">=2 numeric columns (DBSCANForm.variables)"
   },
   "metric": {
    "type": "string",
    "required": false,
    "default": "Euclidean",
    "enum": [
     "Euclidean",
     "Manhattan",
     "Cosine"
    ]
   },
   "standardization": {
    "type": "boolean",
    "required": false,
    "default": true
   },
   "minPts": {
    "type": "integer",
    "required": false,
    "default": 2,
    "meaning": "omitted when empty (server auto)"
   },
   "eps": {
    "type": "number",
    "required": false,
    "default": 3,
    "meaning": "omitted when empty (server auto)"
   }
  },
  "example": {
   "features": [
    "X1",
    "X2"
   ],
   "metric": "Euclidean",
   "standardization": true,
   "minPts": 2,
   "eps": 3
  },
  "response": "data = {eps, minPts, clusterInfo:{clusterLabel:count}, nsamples, nmissing, points}",
  "notes": "getPostData in common.js@~4231430 region; UI rejects >50,000 rows. | sheet: UI creates a 'DBSCAN' sheet; call only computes."
 },
 {
  "key": "hierarchical_clustering",
  "title": "Hierarchical Clustering",
  "section": "Clustering",
  "status": "app_error",
  "why": "DataPro 4.3.2's own Python fails here unless DataPro runs as administrator (it writes a log under C:\\Program Files\\APX-DataPro\\pyc\\log).",
  "endpoint": "/api/v1/g/stats/hierarchic/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric columns (splitObj.Levels)"
   },
   "ID": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "optional ID/label column (splitObj.Response[0])"
   },
   "settings": {
    "type": "object",
    "required": true,
    "meaning": "{number_of_clusters:{known_k:int|null, range_of_k:{lower:int|null, upper:int|null}}, linkage:'ward'|'single'|'complete'|'average', metric:'euclidean'|'manhattan'|'cosine' (ward forces euclidean), standardized:boolean}"
   }
  },
  "example": {
   "variables": [
    "X1",
    "X2"
   ],
   "ID": "",
   "settings": {
    "number_of_clusters": {
     "known_k": 3,
     "range_of_k": {
      "lower": null,
      "upper": null
     }
    },
    "linkage": "ward",
    "metric": "euclidean",
    "standardized": true
   }
  },
  "response": "data = {summary, ...cluster assignments/dendrogram data}",
  "notes": "common.js@~6136076. Defaults hierForm {kType:1,k:3,lowerK:2,upperK:10,linkage:'ward',metric:'euclidean',standardization:true}. filters NOT wrapped. | sheet: UI creates a 'hierCluster' sheet; call only computes."
 },
 {
  "key": "pca",
  "title": "Principal Component Analysis (PCA)",
  "section": "Multivariate",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/pca/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": ">=2 numeric columns (splitObj.Levels)"
   },
   "computeBasedOn": {
    "type": "string",
    "required": false,
    "default": "correlations",
    "enum": [
     "correlations",
     "convariances"
    ],
    "meaning": "sic: 'convariances' spelling used by UI"
   },
   "nComponents": {
    "type": "integer",
    "required": false,
    "default": 0,
    "meaning": "Number(NumberOfComponents); '' -> 0 = all/auto; range [0,nVars]"
   },
   "scoreTableName": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "if non-empty, server saves PC scores into a NEW table with this name"
   }
  },
  "example": {
   "variables": [
    "X1",
    "X2",
    "X3"
   ],
   "computeBasedOn": "correlations",
   "nComponents": 0,
   "scoreTableName": ""
  },
  "response": "data = {eigenvalues:[{variables(Component),eigenvalue,percent,cumPercent}], coefficients, loadings, scores, variables, colorBy, scoreId, rows}",
  "notes": "common.js@~4376659. filters NOT wrapped. | sheet: UI creates a 'pca' sheet; call computes; scoreTableName != '' creates a score table."
 },
 {
  "key": "pls",
  "title": "Partial Least Squares (PLS)",
  "section": "Multivariate",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/plsr/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "dependentVariables": {
    "type": "string[]",
    "required": true,
    "meaning": "Y columns (splitObj.Response)"
   },
   "independentVariables": {
    "type": "string[]",
    "required": true,
    "meaning": "X columns (splitObj.Levels)"
   },
   "custom": {
    "type": "boolean",
    "required": false,
    "default": true,
    "meaning": "true when NumberOfComponents given"
   },
   "components": {
    "type": "integer|null",
    "required": false,
    "default": 1,
    "meaning": "number of components or null for auto (cross-validated)"
   },
   "validateMode": {
    "type": "integer",
    "required": false,
    "default": 2,
    "enum": [
     1,
     2
    ],
    "meaning": "1=Leave-One-Out, 2=KFold"
   },
   "k": {
    "type": "integer|null",
    "required": false,
    "default": 3,
    "meaning": "folds for KFold; null for LOO"
   }
  },
  "example": {
   "dependentVariables": [
    "Y"
   ],
   "independentVariables": [
    "X1",
    "X2",
    "X3"
   ],
   "custom": true,
   "components": 1,
   "validateMode": 2,
   "k": 3
  },
  "response": "data = {loadingX, loadingY, regressionCoefficient, x, y, xallVarianceContributionRate, yallVarianceContributionRate, ss, press, qh2, vip, predictY, k}",
  "notes": "sendPlsrRequest in common.js@~4659096; filters from getPostFilters()=gd(...) passed unwrapped. | sheet: UI creates a 'plsr' sheet; call only computes."
 },
 {
  "key": "arima",
  "title": "Time Series Analysis - ARIMA forecasting",
  "section": "Time Series Analysis",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/timeSeriesAnalysis/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "response": {
    "type": "string",
    "required": true,
    "meaning": "numeric series column"
   },
   "timestamp": {
    "type": "string|null",
    "required": false,
    "default": null,
    "meaning": "optional time column (type 4)"
   },
   "trans": {
    "type": "string",
    "required": false,
    "default": "None",
    "enum": [
     "None",
     "Log(x)",
     "Exp(x)",
     "Box-Cox",
     "x^2",
     "Sqrt(x)"
    ]
   },
   "trans_params": {
    "type": "object",
    "required": false,
    "default": {},
    "meaning": "{lamb:number} only for Box-Cox"
   },
   "lags": {
    "type": "integer",
    "required": false,
    "default": 25,
    "meaning": "autocorrelation lags"
   },
   "stepId": {
    "type": "integer",
    "required": true,
    "enum": [
     1,
     2
    ],
    "meaning": "1 = data diagnostics (stats, ACF/PACF, ADF); 2 = model fitting/forecast"
   },
   "confidence": {
    "type": "number",
    "required": false,
    "default": 0.95,
    "meaning": "step 2 only"
   },
   "forecastPeriods": {
    "type": "integer",
    "required": false,
    "default": 5,
    "meaning": "step 2"
   },
   "includeIntercept": {
    "type": "boolean",
    "required": false,
    "default": true,
    "meaning": "step 2 (form includedPeriods)"
   },
   "modelSettings": {
    "type": "object",
    "required": false,
    "meaning": "step 2: {mode:1|2, models:[{p,d,q,P?,D?,Q?,S?}]}; mode 2 = user-specified model columns M1..Mn from modelTable (default form mode 2 with p=1,d=1); mode 1 sends models:[] (likely automatic)"
   },
   "seasonalPeriods": {
    "type": "integer|null",
    "required": false,
    "default": null,
    "meaning": "step 2: seasonal period (default 12) when includedSeasonal"
   }
  },
  "example": {
   "response": "Y",
   "timestamp": null,
   "trans": "None",
   "lags": 25,
   "confidence": 0.95,
   "forecastPeriods": 5,
   "includeIntercept": true,
   "modelSettings": {
    "mode": 2,
    "models": [
     {
      "p": 1,
      "d": 1
     }
    ]
   },
   "stepId": 2,
   "seasonalPeriods": null,
   "trans_params": {}
  },
  "response": "step1: data.data = {statistics, diagnostics:{acf,pacf,adf:{n,c,ct}}, ts}; step2: data.data = {modelComparison:[{summary:{model,sse,-2loglike,aicc,bic,r2,r2_adj,...}}], parameter estimates, forecasts, residuals}",
  "notes": "common.js@~6779016 (step1, diagnostics dialog) and @~6848812 (step2 main run). Meaning of mode 1 vs 2 inferred (medium). | sheet: UI creates a 'timeSeriesAnalysis' sheet; call only computes."
 },
 {
  "key": "curve_fitting",
  "title": "Curve Fitting",
  "section": "Specialized Methods",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/curveFitting/run/",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "response": {
    "type": "string",
    "required": true,
    "meaning": "Y column"
   },
   "variable": {
    "type": "string",
    "required": true,
    "meaning": "X column"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "category group columns"
   },
   "npts": {
    "type": "integer",
    "required": false,
    "default": 100,
    "meaning": "points for fitted curve"
   },
   "curveInfo": {
    "type": "object",
    "required": true,
    "meaning": "selected models only: {linear:{include_intercept:bool}, polynomial:{degree:int}, exponential:{}, logarithmic:{}, power:{}, logistic:{}, fractional:{}, gaussian:{}, ispline:{degree:int}}; default {linear:{include_intercept:true}}"
   }
  },
  "example": {
   "response": "Y",
   "variable": "X",
   "groupBy": [],
   "npts": 100,
   "curveInfo": {
    "linear": {
     "include_intercept": true
    },
    "polynomial": {
     "degree": 3
    }
   }
  },
  "response": "data = [ per group: {keys, summary:{count,r2,r2Adj,pvalue,keys}, comparison:[{model,sse,r2,bic,aicc,count}], plotdata, errorMessage, ...parameter estimates} ]",
  "notes": "common.js@~4432495. Manual sub-topic Perform_Curve_Fitting.html. | sheet: UI creates a 'curveFitting' sheet; call only computes."
 },
 {
  "key": "cpk_normal",
  "title": "Normal CPK (process capability)",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/cpk/fit",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric column names to analyse"
   },
   "splitBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split/by columns"
   },
   "groupBy": {
    "type": "string",
    "required": false,
    "meaning": "single subgroup column name (CPKForm.groupBy joined); if absent subgroupSize is sent"
   },
   "subgroupSize": {
    "type": "number",
    "required": false,
    "default": 1,
    "meaning": "sent when no groupBy (default 1)"
   },
   "esMethod": {
    "type": "string",
    "required": true,
    "default": "1",
    "enum": [
     "1",
     "2",
     "3",
     "4"
    ],
    "meaning": "within-sigma estimation: 1 Pooled Std Dev, 2 Rbar, 3 Sbar, 4 Average MR (forced when only individual values)"
   },
   "configure": {
    "type": "string",
    "required": true,
    "default": "1",
    "enum": [
     "1",
     "2"
    ],
    "meaning": "1 = spec limits typed in; 2 = spec limits from a config table"
   },
   "parameters": {
    "type": "array<object>",
    "required": true,
    "meaning": "one element. configure=1: {lsl,usl,target,mu,sigmaWithin} ('' when unset; mu/sigmaWithin = historical). configure=2: {configTableId, cpkMap:{lsl,usl,target,mu,sigmaWithin,configVariable,configSplitBy} (column names in config table), cpkSplitBy:string[]}"
   }
  },
  "example": {
   "variables": [
    "Vth"
   ],
   "splitBy": [],
   "subgroupSize": 1,
   "esMethod": "4",
   "configure": "1",
   "parameters": [
    {
     "lsl": 0.3,
     "usl": 0.7,
     "target": 0.5,
     "mu": "",
     "sigmaWithin": ""
    }
   ]
  },
  "response": "data: array of rows (one per variable x split): {variable, keys|key:{splitCol:value}, n, nmiss, cpk, ... capability/performance/OOS statistics}",
  "notes": "Payload built in CPK component getReqParams(); shared with Non-normal CPK. UI forces esMethod '4' (Average MR) when subgroups are individuals."
 },
 {
  "key": "cpk_nonnormal",
  "title": "Non-normal CPK",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/cpknonnormal/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "numeric column names to analyse"
   },
   "splitBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split/by columns"
   },
   "groupBy": {
    "type": "string",
    "required": false,
    "meaning": "single subgroup column name (CPKForm.groupBy joined); if absent subgroupSize is sent"
   },
   "subgroupSize": {
    "type": "number",
    "required": false,
    "default": 1,
    "meaning": "sent when no groupBy (default 1)"
   },
   "esMethod": {
    "type": "string",
    "required": true,
    "default": "1",
    "enum": [
     "1",
     "2",
     "3",
     "4"
    ],
    "meaning": "within-sigma estimation: 1 Pooled Std Dev, 2 Rbar, 3 Sbar, 4 Average MR (forced when only individual values)"
   },
   "configure": {
    "type": "string",
    "required": true,
    "default": "1",
    "enum": [
     "1",
     "2"
    ],
    "meaning": "1 = spec limits typed in; 2 = spec limits from a config table"
   },
   "dist": {
    "type": "string",
    "required": true,
    "enum": [
     "lognormal",
     "exponential",
     "logistic",
     "loglogistic",
     "lev",
     "sev",
     "weibull",
     "frechet",
     "lognormal(3-parameter)",
     "exponential(2-parameter)",
     "loglogistic(3-parameter)",
     "weibull(3-parameter)",
     "frechet(3-parameter)"
    ],
    "meaning": "distribution (CPKForm.distribution)"
   },
   "specInfo": {
    "type": "object",
    "required": true,
    "meaning": "configure=1: {lsl,usl, ...optional fixed params location/threshold/scale/shape (lognormal/logistic/loglogistic/lev/sev: location,scale; 3-parameter adds threshold; weibull/frechet: scale,shape; exponential: scale)}. configure=2: {tableId:configTableId, lsl:<co…"
   }
  },
  "example": {
   "variables": [
    "Leakage"
   ],
   "splitBy": [],
   "subgroupSize": 1,
   "esMethod": "1",
   "configure": "1",
   "dist": "weibull",
   "specInfo": {
    "lsl": 0,
    "usl": 10
   }
  },
  "response": "same row shape as Normal CPK (variable, keys, n, nmiss, capability stats)",
  "notes": "getReqParams() merges getNonNormalParams() instead of 'parameters'."
 },
 {
  "key": "spc_IMR",
  "title": "Variable control chart: I-MR Chart",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/spc/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": true,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "measurement column names"
   },
   "orderBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "single order column"
   },
   "order": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 ascending, 2 descending"
   },
   "phaseBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "phase column"
   },
   "controlType": {
    "type": "number",
    "required": true,
    "default": 3,
    "enum": [
     1,
     2,
     3
    ],
    "meaning": "1 Xbar-R, 2 Xbar-S, 3 I-MR"
   },
   "splitBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split columns"
   },
   "groupBy": {
    "type": "string",
    "required": false,
    "meaning": "subgroup column ('' for I-MR)"
   },
   "subgroupSize": {
    "type": "number|string",
    "required": false,
    "default": 5,
    "meaning": "used when no groupBy ('' for I-MR); Xbar-R 2..100, Xbar-S >=2"
   },
   "thresholdsOfRules": {
    "type": "array<number[]>",
    "required": true,
    "default": [
     [
      3,
      6,
      9,
      14,
      3,
      5,
      8,
      15
     ],
     [
      3
     ]
    ],
    "meaning": "[primary-chart rule K values, secondary-chart rule values]"
   },
   "columnOfLCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "column with historical LCL"
   },
   "columnOfUCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "column with historical UCL"
   },
   "columnOfLCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed LCL"
   },
   "columnOfUCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed UCL"
   },
   "specLimitLCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "LSL column"
   },
   "specLimitUCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "USL column"
   },
   "specLimitLCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed LSL"
   },
   "specLimitUCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed USL"
   },
   "xLabel": {
    "type": "string",
    "required": false,
    "meaning": "x-label column (I-MR only)"
   }
  },
  "example": {
   "controlType": 3,
   "splitBy": [],
   "variables": [
    "Thickness"
   ],
   "columnOfLCL": "",
   "columnOfUCL": "",
   "groupBy": "",
   "orderBy": "",
   "order": 1,
   "thresholdsOfRules": [
    [
     3,
     6,
     9,
     14,
     3,
     5,
     8,
     15
    ],
    [
     3
    ]
   ],
   "phaseBy": "",
   "subgroupSize": "",
   "specLimitLCL": "",
   "specLimitUCL": "",
   "xLabel": "",
   "sortId": "<tableId>_"
  },
  "response": "res.data.data: array (per variable/split) with points, control limits and rule-test results (Control Limit & Test Results table, Results tables)",
  "notes": "Variable SPC component (SPCForm). Same endpoint as attribute/EWMA charts, discriminated by controlType."
 },
 {
  "key": "spc_XbarR",
  "title": "Variable control chart: Xbar-R Chart",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/spc/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": true,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "measurement column names"
   },
   "orderBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "single order column"
   },
   "order": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 ascending, 2 descending"
   },
   "phaseBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "phase column"
   },
   "controlType": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": [
     1,
     2,
     3
    ],
    "meaning": "1 Xbar-R, 2 Xbar-S, 3 I-MR"
   },
   "splitBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split columns"
   },
   "groupBy": {
    "type": "string",
    "required": false,
    "meaning": "subgroup column ('' for I-MR)"
   },
   "subgroupSize": {
    "type": "number|string",
    "required": false,
    "default": 5,
    "meaning": "used when no groupBy ('' for I-MR); Xbar-R 2..100, Xbar-S >=2"
   },
   "thresholdsOfRules": {
    "type": "array<number[]>",
    "required": true,
    "default": [
     [
      3,
      6,
      9,
      14,
      3,
      5,
      8,
      15
     ],
     [
      3
     ]
    ],
    "meaning": "[primary-chart rule K values, secondary-chart rule values]"
   },
   "columnOfLCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "column with historical LCL"
   },
   "columnOfUCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "column with historical UCL"
   },
   "columnOfLCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed LCL"
   },
   "columnOfUCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed UCL"
   },
   "specLimitLCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "LSL column"
   },
   "specLimitUCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "USL column"
   },
   "specLimitLCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed LSL"
   },
   "specLimitUCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed USL"
   },
   "xLabel": {
    "type": "string",
    "required": false,
    "meaning": "x-label column (I-MR only)"
   }
  },
  "example": {
   "controlType": 1,
   "splitBy": [],
   "variables": [
    "Thickness"
   ],
   "columnOfLCL": "",
   "columnOfUCL": "",
   "groupBy": "Lot",
   "orderBy": "",
   "order": 1,
   "thresholdsOfRules": [
    [
     3,
     6,
     9,
     14,
     3,
     5,
     8,
     15
    ],
    [
     3
    ]
   ],
   "phaseBy": "",
   "subgroupSize": 5,
   "specLimitLCL": "",
   "specLimitUCL": "",
   "xLabel": "",
   "sortId": "<tableId>_"
  },
  "response": "res.data.data: array (per variable/split) with points, control limits and rule-test results (Control Limit & Test Results table, Results tables)",
  "notes": "Variable SPC component (SPCForm). Same endpoint as attribute/EWMA charts, discriminated by controlType."
 },
 {
  "key": "spc_XbarS",
  "title": "Variable control chart: Xbar-S Chart",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/spc/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": true,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "measurement column names"
   },
   "orderBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "single order column"
   },
   "order": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 ascending, 2 descending"
   },
   "phaseBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "phase column"
   },
   "controlType": {
    "type": "number",
    "required": true,
    "default": 2,
    "enum": [
     1,
     2,
     3
    ],
    "meaning": "1 Xbar-R, 2 Xbar-S, 3 I-MR"
   },
   "splitBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "split columns"
   },
   "groupBy": {
    "type": "string",
    "required": false,
    "meaning": "subgroup column ('' for I-MR)"
   },
   "subgroupSize": {
    "type": "number|string",
    "required": false,
    "default": 5,
    "meaning": "used when no groupBy ('' for I-MR); Xbar-R 2..100, Xbar-S >=2"
   },
   "thresholdsOfRules": {
    "type": "array<number[]>",
    "required": true,
    "default": [
     [
      3,
      6,
      9,
      14,
      3,
      5,
      8,
      15
     ],
     [
      3
     ]
    ],
    "meaning": "[primary-chart rule K values, secondary-chart rule values]"
   },
   "columnOfLCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "column with historical LCL"
   },
   "columnOfUCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "column with historical UCL"
   },
   "columnOfLCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed LCL"
   },
   "columnOfUCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed UCL"
   },
   "specLimitLCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "LSL column"
   },
   "specLimitUCL": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "USL column"
   },
   "specLimitLCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed LSL"
   },
   "specLimitUCLV": {
    "type": "number",
    "required": false,
    "meaning": "typed USL"
   },
   "xLabel": {
    "type": "string",
    "required": false,
    "meaning": "x-label column (I-MR only)"
   }
  },
  "example": {
   "controlType": 2,
   "splitBy": [],
   "variables": [
    "Thickness"
   ],
   "columnOfLCL": "",
   "columnOfUCL": "",
   "groupBy": "Lot",
   "orderBy": "",
   "order": 1,
   "thresholdsOfRules": [
    [
     3,
     6,
     9,
     14,
     3,
     5,
     8,
     15
    ],
    [
     3
    ]
   ],
   "phaseBy": "",
   "subgroupSize": 5,
   "specLimitLCL": "",
   "specLimitUCL": "",
   "xLabel": "",
   "sortId": "<tableId>_"
  },
  "response": "res.data.data: array (per variable/split) with points, control limits and rule-test results (Control Limit & Test Results table, Results tables)",
  "notes": "Variable SPC component (SPCForm). Same endpoint as attribute/EWMA charts, discriminated by controlType."
 },
 {
  "key": "attribute_P",
  "title": "Attribute control chart: P Chart",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/spc/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": true,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "defect/defective count column names"
   },
   "orderBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "single order column"
   },
   "order": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 ascending, 2 descending"
   },
   "phaseBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "phase column"
   },
   "controlType": {
    "type": "number",
    "required": true,
    "default": 5,
    "enum": [
     4,
     5,
     6,
     7,
     8
    ],
    "meaning": "4 EWMA, 5 P, 6 NP, 7 C, 8 U"
   },
   "groupBy": {
    "type": "string",
    "required": false,
    "meaning": "subgroup column"
   },
   "thresholdsOfRules": {
    "type": "array<number[]>",
    "required": true,
    "default": [
     [
      3,
      6,
      9,
      14,
      3,
      5,
      8,
      15
     ]
    ],
    "meaning": "rule K values (single-element array)"
   },
   "subgroupSize": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "attribute subgroup size (attrSubgroupSize); C chart defaults to 1 when no groupBy"
   },
   "bar": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "historical center line: p for P/NP, c for C, u for U"
   },
   "granularity": {
    "type": "number|string",
    "required": false,
    "default": 2,
    "enum": [
     1,
     2
    ],
    "meaning": "2 Detailed data, 1 Aggregate by subgroup ('' for EWMA)"
   },
   "xLabel": {
    "type": "string",
    "required": false,
    "meaning": "x-label column when granularity=1"
   },
   "lamb": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA lambda"
   },
   "mu": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA historical mean"
   },
   "sigma": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA historical sigma"
   },
   "esMethod": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2,
     3
    ],
    "meaning": "EWMA sigma estimation 1/2/3 (labels from shared constants: Pooled Std Dev, Rbar, Sbar - inferred)"
   }
  },
  "example": {
   "controlType": 5,
   "variables": [
    "Defects"
   ],
   "groupBy": "Lot",
   "orderBy": "",
   "order": 1,
   "thresholdsOfRules": [
    [
     3,
     6,
     9,
     14,
     3,
     5,
     8,
     15
    ]
   ],
   "lamb": "",
   "mu": "",
   "sigma": "",
   "esMethod": 1,
   "subgroupSize": "",
   "bar": "",
   "granularity": 2,
   "phaseBy": "",
   "xLabel": "",
   "sortId": "<tableId>_"
  },
  "response": "res.data.data: array per variable with points, CL/UCL/LCL and test results",
  "notes": "Attribute/EWMA component (EWMAForm). controlType forced to 4 on EWMA sheets; bar = p (5,6), c (7), u (8)."
 },
 {
  "key": "attribute_NP",
  "title": "Attribute control chart: NP Chart",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/spc/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": true,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "defect/defective count column names"
   },
   "orderBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "single order column"
   },
   "order": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 ascending, 2 descending"
   },
   "phaseBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "phase column"
   },
   "controlType": {
    "type": "number",
    "required": true,
    "default": 6,
    "enum": [
     4,
     5,
     6,
     7,
     8
    ],
    "meaning": "4 EWMA, 5 P, 6 NP, 7 C, 8 U"
   },
   "groupBy": {
    "type": "string",
    "required": false,
    "meaning": "subgroup column"
   },
   "thresholdsOfRules": {
    "type": "array<number[]>",
    "required": true,
    "default": [
     [
      3,
      6,
      9,
      14,
      3,
      5,
      8,
      15
     ]
    ],
    "meaning": "rule K values (single-element array)"
   },
   "subgroupSize": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "attribute subgroup size (attrSubgroupSize); C chart defaults to 1 when no groupBy"
   },
   "bar": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "historical center line: p for P/NP, c for C, u for U"
   },
   "granularity": {
    "type": "number|string",
    "required": false,
    "default": 2,
    "enum": [
     1,
     2
    ],
    "meaning": "2 Detailed data, 1 Aggregate by subgroup ('' for EWMA)"
   },
   "xLabel": {
    "type": "string",
    "required": false,
    "meaning": "x-label column when granularity=1"
   },
   "lamb": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA lambda"
   },
   "mu": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA historical mean"
   },
   "sigma": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA historical sigma"
   },
   "esMethod": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2,
     3
    ],
    "meaning": "EWMA sigma estimation 1/2/3 (labels from shared constants: Pooled Std Dev, Rbar, Sbar - inferred)"
   }
  },
  "example": {
   "controlType": 6,
   "variables": [
    "Defects"
   ],
   "groupBy": "Lot",
   "orderBy": "",
   "order": 1,
   "thresholdsOfRules": [
    [
     3,
     6,
     9,
     14,
     3,
     5,
     8,
     15
    ]
   ],
   "lamb": "",
   "mu": "",
   "sigma": "",
   "esMethod": 1,
   "subgroupSize": "",
   "bar": "",
   "granularity": 2,
   "phaseBy": "",
   "xLabel": "",
   "sortId": "<tableId>_"
  },
  "response": "res.data.data: array per variable with points, CL/UCL/LCL and test results",
  "notes": "Attribute/EWMA component (EWMAForm). controlType forced to 4 on EWMA sheets; bar = p (5,6), c (7), u (8)."
 },
 {
  "key": "attribute_C",
  "title": "Attribute control chart: C Chart",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/spc/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": true,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "defect/defective count column names"
   },
   "orderBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "single order column"
   },
   "order": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 ascending, 2 descending"
   },
   "phaseBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "phase column"
   },
   "controlType": {
    "type": "number",
    "required": true,
    "default": 7,
    "enum": [
     4,
     5,
     6,
     7,
     8
    ],
    "meaning": "4 EWMA, 5 P, 6 NP, 7 C, 8 U"
   },
   "groupBy": {
    "type": "string",
    "required": false,
    "meaning": "subgroup column"
   },
   "thresholdsOfRules": {
    "type": "array<number[]>",
    "required": true,
    "default": [
     [
      3,
      6,
      9,
      14,
      3,
      5,
      8,
      15
     ]
    ],
    "meaning": "rule K values (single-element array)"
   },
   "subgroupSize": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "attribute subgroup size (attrSubgroupSize); C chart defaults to 1 when no groupBy"
   },
   "bar": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "historical center line: p for P/NP, c for C, u for U"
   },
   "granularity": {
    "type": "number|string",
    "required": false,
    "default": 2,
    "enum": [
     1,
     2
    ],
    "meaning": "2 Detailed data, 1 Aggregate by subgroup ('' for EWMA)"
   },
   "xLabel": {
    "type": "string",
    "required": false,
    "meaning": "x-label column when granularity=1"
   },
   "lamb": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA lambda"
   },
   "mu": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA historical mean"
   },
   "sigma": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA historical sigma"
   },
   "esMethod": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2,
     3
    ],
    "meaning": "EWMA sigma estimation 1/2/3 (labels from shared constants: Pooled Std Dev, Rbar, Sbar - inferred)"
   }
  },
  "example": {
   "controlType": 7,
   "variables": [
    "Defects"
   ],
   "groupBy": "Lot",
   "orderBy": "",
   "order": 1,
   "thresholdsOfRules": [
    [
     3,
     6,
     9,
     14,
     3,
     5,
     8,
     15
    ]
   ],
   "lamb": "",
   "mu": "",
   "sigma": "",
   "esMethod": 1,
   "subgroupSize": "",
   "bar": "",
   "granularity": 2,
   "phaseBy": "",
   "xLabel": "",
   "sortId": "<tableId>_"
  },
  "response": "res.data.data: array per variable with points, CL/UCL/LCL and test results",
  "notes": "Attribute/EWMA component (EWMAForm). controlType forced to 4 on EWMA sheets; bar = p (5,6), c (7), u (8)."
 },
 {
  "key": "attribute_U",
  "title": "Attribute control chart: U Chart",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/spc/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": true,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "defect/defective count column names"
   },
   "orderBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "single order column"
   },
   "order": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 ascending, 2 descending"
   },
   "phaseBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "phase column"
   },
   "controlType": {
    "type": "number",
    "required": true,
    "default": 8,
    "enum": [
     4,
     5,
     6,
     7,
     8
    ],
    "meaning": "4 EWMA, 5 P, 6 NP, 7 C, 8 U"
   },
   "groupBy": {
    "type": "string",
    "required": false,
    "meaning": "subgroup column"
   },
   "thresholdsOfRules": {
    "type": "array<number[]>",
    "required": true,
    "default": [
     [
      3,
      6,
      9,
      14,
      3,
      5,
      8,
      15
     ]
    ],
    "meaning": "rule K values (single-element array)"
   },
   "subgroupSize": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "attribute subgroup size (attrSubgroupSize); C chart defaults to 1 when no groupBy"
   },
   "bar": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "historical center line: p for P/NP, c for C, u for U"
   },
   "granularity": {
    "type": "number|string",
    "required": false,
    "default": 2,
    "enum": [
     1,
     2
    ],
    "meaning": "2 Detailed data, 1 Aggregate by subgroup ('' for EWMA)"
   },
   "xLabel": {
    "type": "string",
    "required": false,
    "meaning": "x-label column when granularity=1"
   },
   "lamb": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA lambda"
   },
   "mu": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA historical mean"
   },
   "sigma": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA historical sigma"
   },
   "esMethod": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2,
     3
    ],
    "meaning": "EWMA sigma estimation 1/2/3 (labels from shared constants: Pooled Std Dev, Rbar, Sbar - inferred)"
   }
  },
  "example": {
   "controlType": 8,
   "variables": [
    "Defects"
   ],
   "groupBy": "Lot",
   "orderBy": "",
   "order": 1,
   "thresholdsOfRules": [
    [
     3,
     6,
     9,
     14,
     3,
     5,
     8,
     15
    ]
   ],
   "lamb": "",
   "mu": "",
   "sigma": "",
   "esMethod": 1,
   "subgroupSize": "",
   "bar": "",
   "granularity": 2,
   "phaseBy": "",
   "xLabel": "",
   "sortId": "<tableId>_"
  },
  "response": "res.data.data: array per variable with points, CL/UCL/LCL and test results",
  "notes": "Attribute/EWMA component (EWMAForm). controlType forced to 4 on EWMA sheets; bar = p (5,6), c (7), u (8)."
 },
 {
  "key": "ewma",
  "title": "EWMA Chart",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/spc/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": true,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "measurement column names"
   },
   "orderBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "single order column"
   },
   "order": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 ascending, 2 descending"
   },
   "phaseBy": {
    "type": "string",
    "required": false,
    "default": "",
    "meaning": "phase column"
   },
   "controlType": {
    "type": "number",
    "required": true,
    "default": 4,
    "enum": [
     4,
     5,
     6,
     7,
     8
    ],
    "meaning": "4 EWMA, 5 P, 6 NP, 7 C, 8 U"
   },
   "groupBy": {
    "type": "string",
    "required": false,
    "meaning": "subgroup column"
   },
   "thresholdsOfRules": {
    "type": "array<number[]>",
    "required": true,
    "default": [
     [
      3,
      6,
      9,
      14,
      3,
      5,
      8,
      15
     ]
    ],
    "meaning": "rule K values (single-element array)"
   },
   "subgroupSize": {
    "type": "number|string",
    "required": false,
    "default": 1,
    "meaning": "EWMA subgroup size (default 1)"
   },
   "bar": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "'' for EWMA"
   },
   "granularity": {
    "type": "number|string",
    "required": false,
    "default": 2,
    "enum": [
     1,
     2
    ],
    "meaning": "2 Detailed data, 1 Aggregate by subgroup ('' for EWMA)"
   },
   "xLabel": {
    "type": "string",
    "required": false,
    "meaning": "x-label column when granularity=1"
   },
   "lamb": {
    "type": "number|string",
    "required": false,
    "default": 0.2,
    "meaning": "EWMA lambda"
   },
   "mu": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA historical mean"
   },
   "sigma": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "EWMA historical sigma"
   },
   "esMethod": {
    "type": "number",
    "required": false,
    "default": 1,
    "enum": [
     1,
     2,
     3
    ],
    "meaning": "EWMA sigma estimation 1/2/3 (labels from shared constants: Pooled Std Dev, Rbar, Sbar - inferred)"
   }
  },
  "example": {
   "controlType": 4,
   "variables": [
    "Thickness"
   ],
   "groupBy": "Lot",
   "orderBy": "",
   "order": 1,
   "thresholdsOfRules": [
    [
     3,
     6,
     9,
     14,
     3,
     5,
     8,
     15
    ]
   ],
   "lamb": 0.2,
   "mu": "",
   "sigma": "",
   "esMethod": 1,
   "subgroupSize": 1,
   "bar": "",
   "granularity": "",
   "phaseBy": "",
   "xLabel": "",
   "sortId": "<tableId>_"
  },
  "response": "res.data.data: array per variable with points, CL/UCL/LCL and test results",
  "notes": "Attribute/EWMA component (EWMAForm). controlType forced to 4 on EWMA sheets; bar = p (5,6), c (7), u (8)."
 },
 {
  "key": "multivariate_control_chart",
  "title": "Multivariate Control Chart (PCA T2/SPE)",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/MultivariateControlChart/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "variables": {
    "type": "string[]",
    "required": true,
    "meaning": "process variable columns (Response role)"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "GroupBy columns"
   },
   "components": {
    "type": "number",
    "required": false,
    "meaning": "number of PCA components (blank = auto)"
   },
   "fitOnTopN": {
    "type": "number",
    "required": false,
    "meaning": "fit model on first N rows (blank = all)"
   },
   "confidence": {
    "type": "number",
    "required": true,
    "default": 0.95,
    "meaning": "percent/100 (form default 95)"
   }
  },
  "example": {
   "variables": [
    "P1",
    "P2",
    "P3"
   ],
   "groupBy": [],
   "confidence": 0.95
  },
  "response": "data: array per group: {summary:{num,nmiss,ncomponents,cvr,t2Outliers,speOutliers,message}, splitKey:{groupCol:value}, T2/SPE chart and result-table data}",
  "notes": ""
 },
 {
  "key": "bias_linearity",
  "title": "Gage Bias & Linearity Study",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/biasLinearityStudy/run",
  "tableField": "dataTableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "measurement": {
    "type": "string",
    "required": true,
    "meaning": "measurement column (Response)"
   },
   "reference": {
    "type": "string",
    "required": true,
    "meaning": "reference value column (Levels)"
   },
   "part": {
    "type": "string",
    "required": false,
    "meaning": "part column (Step)"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "GroupBy columns"
   },
   "significance": {
    "type": "number",
    "required": true,
    "default": 0.05,
    "meaning": "alpha"
   },
   "multiplier": {
    "type": "number",
    "required": true,
    "default": 6,
    "meaning": "sigma multiplier"
   },
   "configType": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 typed limits, 2 config table"
   },
   "feature": {
    "type": "string",
    "required": true,
    "default": "gage bais and  linearity",
    "meaning": "literal tag sent by UI (typo and double space are verbatim)"
   },
   "lower": {
    "type": "number|string",
    "required": false,
    "meaning": "LSL value (1) or column (2)"
   },
   "upper": {
    "type": "number|string",
    "required": false,
    "meaning": "USL value or column"
   },
   "tolRange": {
    "type": "number|string",
    "required": false,
    "meaning": "tolerance range value or column"
   },
   "processStd": {
    "type": "number|string",
    "required": false,
    "meaning": "process std dev value or column"
   },
   "specTableId": {
    "type": "string",
    "required": false,
    "meaning": "config table id (configType 2)"
   },
   "splitBy": {
    "type": "string[]",
    "required": false,
    "meaning": "config-table split columns (configType 2)"
   }
  },
  "example": {
   "measurement": "Meas",
   "reference": "Ref",
   "part": "Part",
   "groupBy": [],
   "significance": 0.05,
   "multiplier": 6,
   "configType": 1,
   "feature": "gage bais and  linearity",
   "lower": 9,
   "upper": 11
  },
  "response": "res.data.data: array per group (bias table, linearity regression, plot data)",
  "notes": "Table id field is dataTableId, not tableId."
 },
 {
  "key": "type1_gage",
  "title": "Type I Gage Study",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/typeIGageStudy/run",
  "tableField": "dataTableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "measurements": {
    "type": "string[]",
    "required": true,
    "meaning": "measurement column (Levels role, single)"
   },
   "splitBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "GroupBy columns"
   },
   "configType": {
    "type": "string",
    "required": true,
    "default": "1",
    "enum": [
     "1",
     "2"
    ],
    "meaning": "1 typed values, 2 config table"
   },
   "feature": {
    "type": "string",
    "required": true,
    "default": "type i gage study",
    "meaning": "literal tag"
   },
   "alpha": {
    "type": "string",
    "required": true,
    "default": "0.05",
    "meaning": "significance level (stringified)"
   },
   "multiplier": {
    "type": "string",
    "required": true,
    "default": "6",
    "meaning": "sigma multiplier (stringified)"
   },
   "percentOfTolForCg": {
    "type": "string",
    "required": true,
    "default": "0.2",
    "meaning": "% of tolerance for Cg divided by 100 (form default 20)"
   },
   "reference": {
    "type": "string",
    "required": true,
    "meaning": "reference value (1) or column (2)"
   },
   "lower": {
    "type": "string",
    "required": false,
    "meaning": "LSL"
   },
   "upper": {
    "type": "string",
    "required": false,
    "meaning": "USL"
   },
   "tolRange": {
    "type": "string",
    "required": false,
    "meaning": "tolerance range"
   },
   "resolution": {
    "type": "string",
    "required": false,
    "meaning": "gage resolution"
   },
   "specTableId": {
    "type": "string",
    "required": false,
    "meaning": "config table id (2)"
   },
   "splitBy2": {
    "type": "string[]",
    "required": false,
    "meaning": "config-table split columns (2)"
   }
  },
  "example": {
   "measurements": [
    "Meas"
   ],
   "configType": "1",
   "feature": "type i gage study",
   "splitBy": [],
   "alpha": "0.05",
   "multiplier": "6",
   "percentOfTolForCg": "0.2",
   "reference": "10",
   "lower": "9",
   "upper": "11",
   "tolRange": "",
   "resolution": ""
  },
  "response": "data: array per group (Cg, Cgk, bias, t-test, run chart and histogram data)",
  "notes": "Numeric values are sent as strings by the UI."
 },
 {
  "key": "gage_rr",
  "title": "Gage R&R Study",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/GageRR/run",
  "tableField": "dataTableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "meas": {
    "type": "string[]",
    "required": true,
    "meaning": "measurement column (Response role, single)"
   },
   "part": {
    "type": "string[]",
    "required": true,
    "meaning": "part column (Levels role)"
   },
   "operators": {
    "type": "string[]",
    "required": false,
    "meaning": "operator/source columns (Step role)"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "GroupBy column"
   },
   "modelType": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": [
     1,
     2,
     3
    ],
    "meaning": "1 Main Effect, 2 Crossed, 3 Nested"
   },
   "alpha": {
    "type": "number",
    "required": true,
    "default": 0.05,
    "meaning": "significance level"
   },
   "multiplier": {
    "type": "number",
    "required": true,
    "default": 6,
    "meaning": "study variance multiplier"
   },
   "configType": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 typed spec, 2 config table"
   },
   "feature": {
    "type": "string",
    "required": true,
    "default": "gage RR",
    "meaning": "literal tag"
   },
   "processMean": {
    "type": "number",
    "required": false,
    "meaning": "historical process mean"
   },
   "processStd": {
    "type": "number",
    "required": false,
    "meaning": "historical process sigma"
   },
   "tolRange": {
    "type": "number|string",
    "required": false,
    "meaning": "tolerance (1, if set) or column list joined ',' (2)"
   },
   "lower": {
    "type": "number|string",
    "required": false,
    "meaning": "LSL (when no tolRange)"
   },
   "upper": {
    "type": "number|string",
    "required": false,
    "meaning": "USL"
   },
   "specTableId": {
    "type": "string",
    "required": false,
    "meaning": "configType 2"
   },
   "configSplitBy": {
    "type": "string[]",
    "required": false,
    "meaning": "configType 2 split columns"
   }
  },
  "example": {
   "meas": [
    "Meas"
   ],
   "part": [
    "Part"
   ],
   "operators": [
    "Operator"
   ],
   "groupBy": [],
   "modelType": 2,
   "alpha": 0.05,
   "multiplier": 6,
   "configType": 1,
   "feature": "gage RR",
   "lower": 9,
   "upper": 11
  },
  "response": "data: array per group (ANOVA/effect rows incl. 'Residual' source, variance components, %contribution, %study var, %tolerance, distinct categories, chart data)",
  "notes": "Old hidden 'grr' sheet: chart/grrFit -> /api/v1/g/stats/anovagagerr/fit with {tableId, filters (NOT wrapped), measurement, part, operator, modelType, studyVar, historyMean, historySigma, splitBy, configure, lsl/usl | interval | configLslCol/configUslCol/configIntervalCol, configTableId, configSplitBy}."
 },
 {
  "key": "attribute_gage",
  "title": "Attribute Gage Study",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/attributeGaugeChart/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "raters": {
    "type": "string",
    "required": true,
    "meaning": "appraiser column"
   },
   "parts": {
    "type": "string",
    "required": true,
    "meaning": "part column"
   },
   "judgement": {
    "type": "string",
    "required": true,
    "meaning": "judgement/rating column"
   },
   "reference": {
    "type": "string",
    "required": false,
    "meaning": "reference standard column (vs-standard blocks disabled without it)"
   },
   "trialNum": {
    "type": "string",
    "required": false,
    "meaning": "trial number column"
   },
   "freq": {
    "type": "string",
    "required": false,
    "meaning": "frequency column"
   },
   "siglevel": {
    "type": "number",
    "required": true,
    "default": 0.05,
    "meaning": "significance level"
   },
   "conformLevel": {
    "type": "string",
    "required": false,
    "meaning": "judgement value treated as conforming (UI offers distinct judgement values)"
   }
  },
  "example": {
   "raters": "Appraiser",
   "parts": "Part",
   "judgement": "Result",
   "reference": "Standard",
   "trialNum": "Trial",
   "siglevel": 0.05,
   "conformLevel": "Pass"
  },
  "response": "res.data.data: object (within/between appraiser agreement, vs standard, kappa statistics, chart data)",
  "notes": "report/kappaTestRun (/api/v1/g/stats/kappa/run, {data:{filters,tableId,variables,weight,groupBy,method}}) is used by the older hidden 'kappaTest' sheet, not this menu item."
 },
 {
  "key": "variance_component",
  "title": "Variance Component (VDA)",
  "section": "Quality Tools",
  "status": "unavailable",
  "why": "Not available in DataPro 4.3.2 (no backend endpoint).",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "response": {
    "type": "string",
    "required": true,
    "meaning": "response column"
   },
   "fixedEffects": {
    "type": "string[]",
    "required": false,
    "meaning": "fixed effect columns (Levels)"
   },
   "randomEffects": {
    "type": "string[]",
    "required": false,
    "meaning": "random effect terms (Step)"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "meaning": "group columns"
   },
   "includeIntercept": {
    "type": "boolean",
    "required": false,
    "default": true,
    "meaning": "include intercept"
   }
  },
  "example": {
   "response": "Y",
   "fixedEffects": [],
   "randomEffects": [
    "Lot"
   ],
   "groupBy": [],
   "includeIntercept": true
  },
  "response": "unknown",
  "notes": "Menu item is config-gated. Component maps report/getVDAData but NO such action exists in the 4.3.2 renderer store and no matching endpoint is in api.txt: not runnable on this build."
 },
 {
  "key": "acceptance_sampling",
  "title": "Acceptance Sampling Plans",
  "section": "Quality Tools",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/asplan/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "stage": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 One-stage, 2 Two-stage"
   },
   "goal": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 Generate Plans (one-stage only), 2 Evaluate Plans"
   },
   "dist": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": [
     1,
     2,
     3
    ],
    "meaning": "1 Lot/Batch (hypergeometric), 2 Continuous (binomial), 3 Continuous (poisson)"
   },
   "aql": {
    "type": "number",
    "required": true,
    "default": 0.015,
    "meaning": "acceptable quality level"
   },
   "alpha": {
    "type": "number",
    "required": true,
    "default": 0.05,
    "meaning": "producer's risk"
   },
   "rql": {
    "type": "number",
    "required": true,
    "default": 0.15,
    "meaning": "rejectable quality level / LTPD"
   },
   "beta": {
    "type": "number",
    "required": true,
    "default": 0.1,
    "meaning": "consumer's risk"
   },
   "lotSize": {
    "type": "number",
    "required": false,
    "default": 10000,
    "meaning": "lot size (required for dist 1)"
   },
   "plansList": {
    "type": "array<object>",
    "required": false,
    "default": [],
    "meaning": "goal 2 only: [{planId, sampleSize:[n1(,n2)], acceptanceNumber:[c1(,c2)], rejectionNumber:[r1(,r2)]}] (one-stage: rejection = c+1)"
   }
  },
  "example": {
   "stage": 1,
   "goal": 1,
   "dist": 1,
   "aql": 0.015,
   "alpha": 0.05,
   "rql": 0.15,
   "beta": 0.1,
   "lotSize": 10000,
   "plansList": []
  },
  "response": "data: {pdefect, plotDataList (OC/AOQ/ATI curves), summaryList:[{planId, qualityLevel, oddsRatio, averOutQuality, averTotInspection, ...}]}",
  "notes": "No table input; pure calculator."
 },
 {
  "key": "pareto",
  "title": "Pareto",
  "section": "Quality Tools",
  "status": "verified",
  "local": true,
  "params": {
   "variable": {
    "type": "string",
    "required": true,
    "meaning": "category column to count"
   },
   "weight": {
    "type": "string",
    "required": false,
    "meaning": "optional numeric column summed instead of counting rows"
   },
   "top": {
    "type": "number",
    "required": false,
    "default": 20,
    "meaning": "how many categories to list (the rest are summed as Other)"
   }
  },
  "example": {
   "variable": "Bin"
  },
  "response": "categories [{category, count, percent, cumulative_percent}]"
 },
 {
  "key": "cause_effect",
  "title": "Cause-and-Effect (fishbone) Diagram",
  "section": "Quality Tools",
  "status": "unavailable",
  "why": "A drawing tool with no computation.",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {},
  "response": "null",
  "notes": "Drawing tool only: FishMapTable reads rows via report/getTableRowId / report/getTableDataByRowId; no statistical computation. Exclude from a numeric runner."
 },
 {
  "key": "lifetime_distribution",
  "title": "Lifetime Distribution",
  "section": "Reliability",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/lifeDistribution2/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "nested",
  "sortId": false,
  "params": {
   "startTime": {
    "type": "string",
    "required": true,
    "meaning": "time-to-event column (Response[0])"
   },
   "endTime": {
    "type": "string",
    "required": false,
    "meaning": "second time column for interval censoring (Response[1])"
   },
   "censor": {
    "type": "string",
    "required": false,
    "meaning": "censor column (ProcessTime role)"
   },
   "frequency": {
    "type": "string",
    "required": false,
    "meaning": "frequency column (Levels role)"
   },
   "groupBy": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "SeriesSplit columns"
   },
   "dists": {
    "type": "number[]",
    "required": true,
    "enum": [
     1,
     2,
     3,
     4,
     5,
     6,
     7,
     8,
     9,
     10,
     11,
     12,
     13,
     14
    ],
    "meaning": "1 Normal,2 Lognormal,3 Exponential,4 Weibull,5 Frechet,6 Logistic,7 Loglogistic,8 Lev,9 Sev,10 Lognormal(3P),11 Exponential(2P),12 Weibull(3P),13 Loglogistic(3P),14 Frechet(3P); UI disables some when min<=0; 10-14 unavailable with esMethod 'ls'; with groupBy o…"
   },
   "confidence": {
    "type": "number",
    "required": true,
    "default": 0.95,
    "meaning": "percent/100 (form default 95)"
   },
   "threshold": {
    "type": "number",
    "required": false,
    "meaning": "fixed gamma for 3P/2P dists (only with groupBy + fixGama checkbox)"
   },
   "failProb": {
    "type": "number",
    "required": false,
    "meaning": "failure probability for lifetime estimate"
   },
   "lifetime": {
    "type": "number",
    "required": false,
    "meaning": "time for failure-probability estimate"
   },
   "scale": {
    "type": "object",
    "required": true,
    "default": {
     "key": {},
     "dist": null
    },
    "meaning": "probability-plot scale: {key:{},dist:null} none; {key:{},dist:<code>} without groupBy; {key:{groupCol:value},dist:<code>} with groupBy"
   },
   "esMethod": {
    "type": "string",
    "required": false,
    "default": "mle",
    "enum": [
     "mle",
     "ls"
    ],
    "meaning": "estimation method"
   }
  },
  "example": {
   "startTime": "Hours",
   "censor": "Censor",
   "groupBy": [],
   "dists": [
    4,
    2
   ],
   "confidence": 0.95,
   "failProb": 0.1,
   "lifetime": 1000,
   "scale": {
    "key": {},
    "dist": null
   },
   "esMethod": "mle"
  },
  "response": "data: {paraEs (parameter estimates per dist), lifeEs (lifetime estimates), probEs (failure-probability estimates), plotdata:{groups:[...]}, model comparison}",
  "notes": ""
 },
 {
  "key": "product_failure_analysis",
  "title": "Product Failure Analysis",
  "section": "Reliability",
  "status": "unverified",
  "endpoint": "/api/v1/g/stats/pfAnalysis/run",
  "tableField": "tableId",
  "filterKey": "filters",
  "filterShape": "flat",
  "sortId": false,
  "params": {
   "pcount": {
    "type": "string",
    "required": true,
    "meaning": "production count column (Response)"
   },
   "timestamp": {
    "type": "string",
    "required": true,
    "meaning": "timestamp/period column (ProcessTime, date type)"
   },
   "fcount": {
    "type": "string[]",
    "required": true,
    "meaning": "failure count columns, one per return period (Levels, Nevada layout)"
   },
   "groupby": {
    "type": "string[]",
    "required": false,
    "default": [],
    "meaning": "GroupBy columns"
   },
   "dists": {
    "type": "number[]",
    "required": true,
    "default": [
     4
    ],
    "enum": [
     1,
     2,
     3,
     4,
     5,
     6,
     7,
     8,
     9
    ],
    "meaning": "1 Normal,2 Lognormal,3 Exponential,4 Weibull,5 Frechet,6 Logistic,7 Loglogistic,8 Lev,9 Sev"
   },
   "confidence": {
    "type": "number",
    "required": true,
    "default": 0.95,
    "meaning": "percent/100"
   },
   "periods": {
    "type": "number",
    "required": true,
    "default": 5,
    "meaning": "forecast periods"
   },
   "ftype": {
    "type": "number",
    "required": true,
    "default": 1,
    "enum": [
     1,
     2
    ],
    "meaning": "1 Incremental Counts, 2 Cumulative Counts"
   },
   "pcountForecast": {
    "type": "array",
    "required": false,
    "default": [],
    "meaning": "user-edited future production counts"
   },
   "contractPeriods": {
    "type": "number|string",
    "required": false,
    "default": "",
    "meaning": "contractual period (when shown)"
   }
  },
  "example": {
   "pcount": "Shipped",
   "timestamp": "Month",
   "fcount": [
    "R1",
    "R2",
    "R3"
   ],
   "groupby": [],
   "dists": [
    4
   ],
   "confidence": 0.95,
   "periods": 5,
   "ftype": 1,
   "pcountForecast": [],
   "contractPeriods": ""
  },
  "response": "data: {timeType (ms|s|m|h|D|M|Y), timestamp[], distParaEs:{<distCode>:{estimate,cov,...}}, ecdf, forecast tables, model comparison}",
  "notes": "Follow-ups: report/getPfaModelData (/api/v1/g/stats/pfaScale/run, raw body {ecdf, distParaEs, scale:<distCode, 0=None>}) for probability-plot rescaling; report/getPfaProfilerData (/api/v1/g/stats/distributionProfiler/run, raw body {distsInfo:[{dist,params:distParaEs[d].estimate,cov,xstar|ystar}],confidence,npts:100,mode:1}) for profilers."
 },
 {
  "key": "doe_screening",
  "title": "DOE: Screening Design",
  "section": "DOE (not in manual chapter)",
  "status": "unavailable",
  "why": "DOE design generators are not wired up yet (their inputs were not traced).",
  "endpoint": "/api/v1/g/stats/doeScreen/run/",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "factors": {
    "type": "array<object>",
    "required": true,
    "meaning": "factor definitions from doeSelectPanel.getPostFactor() (name, type, levels/low/high...); shape not traced"
   },
   "showPatternLimit": {
    "type": "number",
    "required": false,
    "default": 40,
    "meaning": "set by UI"
   }
  },
  "response": "data: design table (headers/rows, pattern); UI then evaluates via report/createDoeEvaluate {factors,headers,rows,modelTerms}",
  "notes": "Not in the manual's Statistical Tools chapter. The generated design is turned into a new data table by the UI (setCommonDataFromWorkbook/addColumn). screeningType 1 uses report/getCustomDesign instead."
 },
 {
  "key": "doe_full_factorial",
  "title": "DOE: Full Factorial Design",
  "section": "DOE (not in manual chapter)",
  "status": "unavailable",
  "why": "DOE design generators are not wired up yet (their inputs were not traced).",
  "endpoint": "/api/v1/g/stats/doe/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "factors": {
    "type": "array<object>",
    "required": true,
    "meaning": "factor definitions from doeSelectPanel.getPostFactor() (name, type, levels/low/high...); shape not traced"
   },
   "showPatternLimit": {
    "type": "number",
    "required": false,
    "default": 40,
    "meaning": "set by UI"
   }
  },
  "response": "data: design table (headers/rows, pattern); UI then evaluates via report/createDoeEvaluate {factors,headers,rows,modelTerms}",
  "notes": "Not in the manual's Statistical Tools chapter. The generated design is turned into a new data table by the UI (setCommonDataFromWorkbook/addColumn). Default branch: dispatched as {data:<postFactor>}."
 },
 {
  "key": "doe_response_surface",
  "title": "DOE: Response Surface Design",
  "section": "DOE (not in manual chapter)",
  "status": "unavailable",
  "why": "DOE design generators are not wired up yet (their inputs were not traced).",
  "endpoint": "/api/v1/g/stats/doe/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "factors": {
    "type": "array<object>",
    "required": true,
    "meaning": "factor definitions from doeSelectPanel.getPostFactor() (name, type, levels/low/high...); shape not traced"
   },
   "showPatternLimit": {
    "type": "number",
    "required": false,
    "default": 40,
    "meaning": "set by UI"
   }
  },
  "response": "data: design table (headers/rows, pattern); UI then evaluates via report/createDoeEvaluate {factors,headers,rows,modelTerms}",
  "notes": "Not in the manual's Statistical Tools chapter. The generated design is turned into a new data table by the UI (setCommonDataFromWorkbook/addColumn). Default branch: dispatched as {data:<postFactor>}."
 },
 {
  "key": "doe_taguchi",
  "title": "DOE: Taguchi Design",
  "section": "DOE (not in manual chapter)",
  "status": "unavailable",
  "why": "DOE design generators are not wired up yet (their inputs were not traced).",
  "endpoint": "/api/v1/g/stats/newDoetaguchiDesign/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "factors": {
    "type": "array<object>",
    "required": true,
    "meaning": "factor definitions from doeSelectPanel.getPostFactor() (name, type, levels/low/high...); shape not traced"
   },
   "showPatternLimit": {
    "type": "number",
    "required": false,
    "default": 40,
    "meaning": "set by UI"
   }
  },
  "response": "data: design table (headers/rows, pattern); UI then evaluates via report/createDoeEvaluate {factors,headers,rows,modelTerms}",
  "notes": "Not in the manual's Statistical Tools chapter. The generated design is turned into a new data table by the UI (setCommonDataFromWorkbook/addColumn). "
 },
 {
  "key": "doe_mixture",
  "title": "DOE: Mixture Design",
  "section": "DOE (not in manual chapter)",
  "status": "unavailable",
  "why": "DOE design generators are not wired up yet (their inputs were not traced).",
  "endpoint": "/api/v1/g/stats/mixturedesign/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "factors": {
    "type": "array<object>",
    "required": true,
    "meaning": "factor definitions from doeSelectPanel.getPostFactor() (name, type, levels/low/high...); shape not traced"
   },
   "showPatternLimit": {
    "type": "number",
    "required": false,
    "default": 40,
    "meaning": "set by UI"
   }
  },
  "response": "data: design table (headers/rows, pattern); UI then evaluates via report/createDoeEvaluate {factors,headers,rows,modelTerms}",
  "notes": "Not in the manual's Statistical Tools chapter. The generated design is turned into a new data table by the UI (setCommonDataFromWorkbook/addColumn). "
 },
 {
  "key": "doe_bibd",
  "title": "DOE: Balanced Incomplete Block Design",
  "section": "DOE (not in manual chapter)",
  "status": "unavailable",
  "why": "DOE design generators are not wired up yet (their inputs were not traced).",
  "endpoint": "/api/v1/g/stats/bibd/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "factors": {
    "type": "array<object>",
    "required": true,
    "meaning": "factor definitions from doeSelectPanel.getPostFactor() (name, type, levels/low/high...); shape not traced"
   },
   "showPatternLimit": {
    "type": "number",
    "required": false,
    "default": 40,
    "meaning": "set by UI"
   }
  },
  "response": "data: design table (headers/rows, pattern); UI then evaluates via report/createDoeEvaluate {factors,headers,rows,modelTerms}",
  "notes": "Not in the manual's Statistical Tools chapter. The generated design is turned into a new data table by the UI (setCommonDataFromWorkbook/addColumn). Separate component; dispatched as {data:getPostData()}."
 },
 {
  "key": "doe_custom",
  "title": "DOE: Custom Design",
  "section": "DOE (not in manual chapter)",
  "status": "unavailable",
  "why": "DOE design generators are not wired up yet (their inputs were not traced).",
  "endpoint": "/api/v1/g/stats/customDesign/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "factors": {
    "type": "array<object>",
    "required": true,
    "meaning": "factor definitions from doeSelectPanel.getPostFactor() (name, type, levels/low/high...); shape not traced"
   },
   "showPatternLimit": {
    "type": "number",
    "required": false,
    "default": 40,
    "meaning": "set by UI"
   }
  },
  "response": "data: design table (headers/rows, pattern); UI then evaluates via report/createDoeEvaluate {factors,headers,rows,modelTerms}",
  "notes": "Not in the manual's Statistical Tools chapter. The generated design is turned into a new data table by the UI (setCommonDataFromWorkbook/addColumn). "
 },
 {
  "key": "doe_augment",
  "title": "DOE: Augment Design",
  "section": "DOE (not in manual chapter)",
  "status": "unavailable",
  "why": "DOE design generators are not wired up yet (their inputs were not traced).",
  "endpoint": "/api/v1/g/stats/newDoeaugment/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "factors": {
    "type": "array<object>",
    "required": true,
    "meaning": "factor definitions from doeSelectPanel.getPostFactor() (name, type, levels/low/high...); shape not traced"
   },
   "showPatternLimit": {
    "type": "number",
    "required": false,
    "default": 40,
    "meaning": "set by UI"
   }
  },
  "response": "data: design table (headers/rows, pattern); UI then evaluates via report/createDoeEvaluate {factors,headers,rows,modelTerms}",
  "notes": "Not in the manual's Statistical Tools chapter. The generated design is turned into a new data table by the UI (setCommonDataFromWorkbook/addColumn). "
 },
 {
  "key": "doe_modeling",
  "title": "DOE: DOE Modeling",
  "section": "DOE (not in manual chapter)",
  "status": "unavailable",
  "why": "DOE design generators are not wired up yet (their inputs were not traced).",
  "endpoint": "/api/v1/g/stats/doeoptmizer/run/",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "factors": {
    "type": "array<object>",
    "required": true,
    "meaning": "factor definitions from doeSelectPanel.getPostFactor() (name, type, levels/low/high...); shape not traced"
   },
   "showPatternLimit": {
    "type": "number",
    "required": false,
    "default": 40,
    "meaning": "set by UI"
   }
  },
  "response": "data: design table (headers/rows, pattern); UI then evaluates via report/createDoeEvaluate {factors,headers,rows,modelTerms}",
  "notes": "Not in the manual's Statistical Tools chapter. The generated design is turned into a new data table by the UI (setCommonDataFromWorkbook/addColumn). Modeling/optimizer sheet with many follow-up actions (predictionProfiler, contour, surface, simulator)."
 },
 {
  "key": "power_one_sample_mean",
  "title": "Power for One Sample Mean (Sample Size Analyzer)",
  "section": "Sample Size Analyzers (not in manual)",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/oneSampleMean/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "targetPower": {
    "type": "number|null",
    "required": false,
    "meaning": "set instead of power when solving for target power (power sent as undefined)"
   },
   "xranges": {
    "type": "object",
    "required": false,
    "meaning": "{<plotId>:[ranges]} for profiler curves; {} likely acceptable (unverified)"
   },
   "sampleSize": {
    "type": "number",
    "required": false,
    "default": 30,
    "meaning": "One of: sampleSize,dtd,std,changed(sample_size|dtd|std = quantity to vary),power,alternative(one-sided|two-sided),alpha,method(z = sigma known, t = unknown)"
   },
   "dtd": {
    "type": "number",
    "required": false,
    "default": 0.5,
    "meaning": "One of: sampleSize,dtd,std,changed(sample_size|dtd|std = quantity to vary),power,alternative(one-sided|two-sided),alpha,method(z = sigma known, t = unknown)"
   },
   "std": {
    "type": "number",
    "required": false,
    "default": 1,
    "meaning": "One of: sampleSize,dtd,std,changed(sample_size|dtd|std = quantity to vary),power,alternative(one-sided|two-sided),alpha,method(z = sigma known, t = unknown)"
   },
   "changed": {
    "type": "string",
    "required": false,
    "default": "sample_size",
    "meaning": "One of: sampleSize,dtd,std,changed(sample_size|dtd|std = quantity to vary),power,alternative(one-sided|two-sided),alpha,method(z = sigma known, t = unknown)"
   },
   "alternative": {
    "type": "string",
    "required": false,
    "default": "two-sided",
    "meaning": "One of: sampleSize,dtd,std,changed(sample_size|dtd|std = quantity to vary),power,alternative(one-sided|two-sided),alpha,method(z = sigma known, t = unknown)"
   },
   "alpha": {
    "type": "number",
    "required": false,
    "default": 0.05,
    "meaning": "One of: sampleSize,dtd,std,changed(sample_size|dtd|std = quantity to vary),power,alternative(one-sided|two-sided),alpha,method(z = sigma known, t = unknown)"
   },
   "method": {
    "type": "string",
    "required": false,
    "default": "t",
    "meaning": "One of: sampleSize,dtd,std,changed(sample_size|dtd|std = quantity to vary),power,alternative(one-sided|two-sided),alpha,method(z = sigma known, t = unknown)"
   },
   "power": {
    "type": "number|string",
    "required": false,
    "meaning": "One of: sampleSize,dtd,std,changed(sample_size|dtd|std = quantity to vary),power,alternative(one-sided|two-sided),alpha,method(z = sigma known, t = unknown)"
   }
  },
  "example": {
   "sampleSize": 30,
   "dtd": 0.5,
   "std": 1,
   "changed": "sample_size",
   "alternative": "two-sided",
   "alpha": 0.05,
   "method": "t",
   "targetPower": null,
   "xranges": {}
  },
  "response": "res.data.data: computed row(s) (e.g. sampleSize, power / sigmalevel) plus profiler curve data",
  "notes": "Component lives in renderer.js; payload = pick of field list oM[chartType] from settings + profiler inputs (defaults from qS). Menu group 'Sample Size Analyzers' is not in the manual's Statistical Tools chapter."
 },
 {
  "key": "power_one_sample_proportion",
  "title": "Power for One Sample Proportion (Sample Size Analyzer)",
  "section": "Sample Size Analyzers (not in manual)",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/oneSampleProportion/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "targetPower": {
    "type": "number|null",
    "required": false,
    "meaning": "set instead of power when solving for target power (power sent as undefined)"
   },
   "xranges": {
    "type": "object",
    "required": false,
    "meaning": "{<plotId>:[ranges]} for profiler curves; {} likely acceptable (unverified)"
   },
   "sampleSize": {
    "type": "number",
    "required": false,
    "default": 30,
    "meaning": "One of: sampleSize,p0,pa,changed(sample_size|p0|pa),power,alternative,alpha,method"
   },
   "p0": {
    "type": "number",
    "required": false,
    "default": 0.5,
    "meaning": "One of: sampleSize,p0,pa,changed(sample_size|p0|pa),power,alternative,alpha,method"
   },
   "pa": {
    "type": "number",
    "required": false,
    "default": 0.75,
    "meaning": "One of: sampleSize,p0,pa,changed(sample_size|p0|pa),power,alternative,alpha,method"
   },
   "changed": {
    "type": "string",
    "required": false,
    "default": "sample_size",
    "meaning": "One of: sampleSize,p0,pa,changed(sample_size|p0|pa),power,alternative,alpha,method"
   },
   "alternative": {
    "type": "string",
    "required": false,
    "default": "two-sided",
    "meaning": "One of: sampleSize,p0,pa,changed(sample_size|p0|pa),power,alternative,alpha,method"
   },
   "alpha": {
    "type": "number",
    "required": false,
    "default": 0.05,
    "meaning": "One of: sampleSize,p0,pa,changed(sample_size|p0|pa),power,alternative,alpha,method"
   },
   "power": {
    "type": "number|string",
    "required": false,
    "meaning": "One of: sampleSize,p0,pa,changed(sample_size|p0|pa),power,alternative,alpha,method"
   },
   "method": {
    "type": "number|string",
    "required": false,
    "meaning": "One of: sampleSize,p0,pa,changed(sample_size|p0|pa),power,alternative,alpha,method"
   }
  },
  "example": {
   "sampleSize": 30,
   "p0": 0.5,
   "pa": 0.75,
   "changed": "sample_size",
   "alternative": "two-sided",
   "alpha": 0.05,
   "targetPower": null,
   "xranges": {}
  },
  "response": "res.data.data: computed row(s) (e.g. sampleSize, power / sigmalevel) plus profiler curve data",
  "notes": "Component lives in renderer.js; payload = pick of field list oM[chartType] from settings + profiler inputs (defaults from qS). Menu group 'Sample Size Analyzers' is not in the manual's Statistical Tools chapter."
 },
 {
  "key": "power_two_sample_means",
  "title": "Power for Two Independent Sample Means (Sample Size Analyzer)",
  "section": "Sample Size Analyzers (not in manual)",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/twoSampleMean/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "targetPower": {
    "type": "number|null",
    "required": false,
    "meaning": "set instead of power when solving for target power (power sent as undefined)"
   },
   "xranges": {
    "type": "object",
    "required": false,
    "meaning": "{<plotId>:[ranges]} for profiler curves; {} likely acceptable (unverified)"
   },
   "sampleSize1": {
    "type": "number",
    "required": false,
    "default": 30,
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   },
   "sampleSize2": {
    "type": "number",
    "required": false,
    "default": 30,
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   },
   "dtd": {
    "type": "number",
    "required": false,
    "default": 0.5,
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   },
   "std1": {
    "type": "number",
    "required": false,
    "default": 1,
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   },
   "std2": {
    "type": "number",
    "required": false,
    "default": 1,
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   },
   "changed": {
    "type": "string",
    "required": false,
    "default": "total_sample",
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   },
   "locked": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   },
   "alternative": {
    "type": "string",
    "required": false,
    "default": "two-sided",
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   },
   "alpha": {
    "type": "number",
    "required": false,
    "default": 0.05,
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   },
   "method": {
    "type": "string",
    "required": false,
    "default": "t",
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   },
   "power": {
    "type": "number|string",
    "required": false,
    "meaning": "One of: sampleSize1,sampleSize2,dtd,std1,std2,changed(total_sample|sample_size1|sample_size2|dtd|std1|std2),power,alternative,alpha,method,locked"
   }
  },
  "example": {
   "sampleSize1": 30,
   "sampleSize2": 30,
   "dtd": 0.5,
   "std1": 1,
   "std2": 1,
   "changed": "total_sample",
   "locked": false,
   "alternative": "two-sided",
   "alpha": 0.05,
   "method": "t",
   "targetPower": null,
   "xranges": {}
  },
  "response": "res.data.data: computed row(s) (e.g. sampleSize, power / sigmalevel) plus profiler curve data",
  "notes": "Component lives in renderer.js; payload = pick of field list oM[chartType] from settings + profiler inputs (defaults from qS). Menu group 'Sample Size Analyzers' is not in the manual's Statistical Tools chapter."
 },
 {
  "key": "power_two_sample_proportions",
  "title": "Power for Two Independent Sample Proportions (Sample Size Analyzer)",
  "section": "Sample Size Analyzers (not in manual)",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/twoSampleProportion/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "targetPower": {
    "type": "number|null",
    "required": false,
    "meaning": "set instead of power when solving for target power (power sent as undefined)"
   },
   "xranges": {
    "type": "object",
    "required": false,
    "meaning": "{<plotId>:[ranges]} for profiler curves; {} likely acceptable (unverified)"
   },
   "sampleSize1": {
    "type": "number",
    "required": false,
    "default": 30,
    "meaning": "One of: sampleSize1,sampleSize2,p1,p2,changed,power,alternative,alpha,locked"
   },
   "sampleSize2": {
    "type": "number",
    "required": false,
    "default": 30,
    "meaning": "One of: sampleSize1,sampleSize2,p1,p2,changed,power,alternative,alpha,locked"
   },
   "p1": {
    "type": "number",
    "required": false,
    "default": 0.5,
    "meaning": "One of: sampleSize1,sampleSize2,p1,p2,changed,power,alternative,alpha,locked"
   },
   "p2": {
    "type": "number",
    "required": false,
    "default": 0.75,
    "meaning": "One of: sampleSize1,sampleSize2,p1,p2,changed,power,alternative,alpha,locked"
   },
   "changed": {
    "type": "string",
    "required": false,
    "default": "total_sample",
    "meaning": "One of: sampleSize1,sampleSize2,p1,p2,changed,power,alternative,alpha,locked"
   },
   "locked": {
    "type": "boolean",
    "required": false,
    "default": false,
    "meaning": "One of: sampleSize1,sampleSize2,p1,p2,changed,power,alternative,alpha,locked"
   },
   "alternative": {
    "type": "string",
    "required": false,
    "default": "two-sided",
    "meaning": "One of: sampleSize1,sampleSize2,p1,p2,changed,power,alternative,alpha,locked"
   },
   "alpha": {
    "type": "number",
    "required": false,
    "default": 0.05,
    "meaning": "One of: sampleSize1,sampleSize2,p1,p2,changed,power,alternative,alpha,locked"
   },
   "power": {
    "type": "number|string",
    "required": false,
    "meaning": "One of: sampleSize1,sampleSize2,p1,p2,changed,power,alternative,alpha,locked"
   }
  },
  "example": {
   "sampleSize1": 30,
   "sampleSize2": 30,
   "p1": 0.5,
   "p2": 0.75,
   "changed": "total_sample",
   "locked": false,
   "alternative": "two-sided",
   "alpha": 0.05,
   "targetPower": null,
   "xranges": {}
  },
  "response": "res.data.data: computed row(s) (e.g. sampleSize, power / sigmalevel) plus profiler curve data",
  "notes": "Component lives in renderer.js; payload = pick of field list oM[chartType] from settings + profiler inputs (defaults from qS). Menu group 'Sample Size Analyzers' is not in the manual's Statistical Tools chapter."
 },
 {
  "key": "power_anova",
  "title": "Power for ANOVA (Sample Size Analyzer)",
  "section": "Sample Size Analyzers (not in manual)",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/powerAnova/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "targetPower": {
    "type": "number|null",
    "required": false,
    "meaning": "set instead of power when solving for target power (power sent as undefined)"
   },
   "xranges": {
    "type": "object",
    "required": false,
    "meaning": "{<plotId>:[ranges]} for profiler curves; {} likely acceptable (unverified)"
   },
   "sampleSize": {
    "type": "number",
    "required": false,
    "default": 30,
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   },
   "varWithin": {
    "type": "number",
    "required": false,
    "default": 2,
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   },
   "varBetween": {
    "type": "number",
    "required": false,
    "default": 0.5,
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   },
   "delta": {
    "type": "number",
    "required": false,
    "default": 1,
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   },
   "muK": {
    "type": "object",
    "required": false,
    "default": [
     1,
     0,
     1
    ],
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   },
   "changed": {
    "type": "string",
    "required": false,
    "default": "sample_size",
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   },
   "alpha": {
    "type": "number",
    "required": false,
    "default": 0.05,
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   },
   "testSpec": {
    "type": "string",
    "required": false,
    "default": "group_means",
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   },
   "k": {
    "type": "number",
    "required": false,
    "default": 3,
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   },
   "power": {
    "type": "number|string",
    "required": false,
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   },
   "maxDiffSpec": {
    "type": "number|string",
    "required": false,
    "meaning": "One of: sampleSize,varWithin,varBetween,delta,muK,changed,power,alpha,testSpec(group_means|between_groups|maximum_difference),maxDiffSpec,k"
   }
  },
  "example": {
   "sampleSize": 30,
   "varWithin": 2,
   "varBetween": 0.5,
   "delta": 1,
   "muK": [
    1,
    0,
    1
   ],
   "changed": "sample_size",
   "alpha": 0.05,
   "testSpec": "group_means",
   "k": 3,
   "targetPower": null,
   "xranges": {}
  },
  "response": "res.data.data: computed row(s) (e.g. sampleSize, power / sigmalevel) plus profiler curve data",
  "notes": "Component lives in renderer.js; payload = pick of field list oM[chartType] from settings + profiler inputs (defaults from qS). Menu group 'Sample Size Analyzers' is not in the manual's Statistical Tools chapter."
 },
 {
  "key": "sigma_quality_level",
  "title": "Sigma Quality Level (Sample Size Analyzer)",
  "section": "Sample Size Analyzers (not in manual)",
  "status": "verified",
  "endpoint": "/api/v1/g/stats/sigmaql/run",
  "tableField": null,
  "filterKey": null,
  "filterShape": null,
  "sortId": false,
  "params": {
   "targetPower": {
    "type": "number|null",
    "required": false,
    "meaning": "set instead of power when solving for target power (power sent as undefined)"
   },
   "xranges": {
    "type": "object",
    "required": false,
    "meaning": "{<plotId>:[ranges]} for profiler curves; {} likely acceptable (unverified)"
   },
   "n": {
    "type": "number",
    "required": false,
    "default": 1000000,
    "meaning": "One of: n (opportunities), d (defects, < n), sigmalevel, solveFor(opportunities|defects); targetSigmaLevel sent instead of sigmalevel when solving"
   },
   "d": {
    "type": "number",
    "required": false,
    "default": 10,
    "meaning": "One of: n (opportunities), d (defects, < n), sigmalevel, solveFor(opportunities|defects); targetSigmaLevel sent instead of sigmalevel when solving"
   },
   "solveFor": {
    "type": "string",
    "required": false,
    "default": "opportunities",
    "meaning": "One of: n (opportunities), d (defects, < n), sigmalevel, solveFor(opportunities|defects); targetSigmaLevel sent instead of sigmalevel when solving"
   },
   "targetSigmaLevel": {
    "type": "object",
    "required": false,
    "default": null,
    "meaning": "One of: n (opportunities), d (defects, < n), sigmalevel, solveFor(opportunities|defects); targetSigmaLevel sent instead of sigmalevel when solving"
   },
   "sigmalevel": {
    "type": "number|string",
    "required": false,
    "meaning": "One of: n (opportunities), d (defects, < n), sigmalevel, solveFor(opportunities|defects); targetSigmaLevel sent instead of sigmalevel when solving"
   }
  },
  "example": {
   "n": 1000000,
   "d": 10,
   "solveFor": "opportunities",
   "targetSigmaLevel": null,
   "xranges": {}
  },
  "response": "res.data.data: computed row(s) (e.g. sampleSize, power / sigmalevel) plus profiler curve data",
  "notes": "Component lives in renderer.js; payload = pick of field list oM[chartType] from settings + profiler inputs (defaults from qS). Menu group 'Sample Size Analyzers' is not in the manual's Statistical Tools chapter."
 }
];

export interface StatsParam { type?: string; required: boolean; default?: unknown; enum?: unknown; meaning?: string }
export interface StatsEntry { key: string; title: string; section: string; status: "verified" | "unverified" | "app_error" | "unavailable"; why?: string; local?: boolean; endpoint?: string; tableField?: string | null; filterKey?: string | null; filterShape?: string | null; sortId?: boolean; params: Record<string, StatsParam>; example?: Record<string, unknown>; response?: string; notes?: string }
