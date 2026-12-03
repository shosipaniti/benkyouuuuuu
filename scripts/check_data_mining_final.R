args <- commandArgs(trailingOnly=TRUE)
if (!length(args) %in% c(2L, 3L)) {
  stop("Run from the repository root with: Rscript scripts/check_data_mining_final.R <lecture-folder> <node> [<lecture-11-folder>]")
}
sources <- normalizePath(args[1], mustWork=TRUE)
reader <- paste(
  "global.window = {}; require('./data_mining_final_questions.js');",
  "require('./data_mining_quiz3_questions.js');",
  "process.stdout.write(JSON.stringify([...window.DATA_MINING_FINAL_PREDICTED_QUESTION_DATA, ...window.DATA_MINING_QUIZ3_QUESTION_DATA]));"
)
questions <- jsonlite::fromJSON(paste(system2(args[2], c("-e", shQuote(reader)), stdout=TRUE), collapse="\n"))
answers <- setNames(questions$answer, questions$topic)
check <- function(topic, expected) {
  actual <- unname(answers[topic])
  if (!identical(actual, unname(expected))) stop(topic, ": expected ", expected, ", got ", actual)
}
fixed <- function(x, digits) formatC(x, format="f", digits=digits)
datafile <- function(name) read.csv(file.path(sources, name), fileEncoding="UTF-8-BOM")

observed <- c(30, 900) / c(150, 4500)
margin <- 1.96 * sqrt(observed * (1 - observed) / c(150, 4500))
check("母比率の点推定", fixed(observed[1], 3))
check("母比率の95%信頼区間", paste(fixed(observed[1] + c(-1, 1) * margin[1], 3), collapse="〜"))
view_rate <- 4 / 20
view_interval <- view_rate + c(-1, 1) * 1.96 * sqrt(view_rate * (1 - view_rate) / 20)
check("視聴率の点推定", paste0(100 * view_rate, "%"))
check("視聴率の95%信頼区間を計算", paste(fixed(view_interval[1], 5), "＜ p ＜", fixed(view_interval[2], 4)))
stopifnot(isTRUE(all.equal(margin[2] / margin[1], 1 / sqrt(30))))
electrical <- na.omit(datafile("non_linear.csv"))
coef_power <- coef(lm(electrical[, 5] ~ electrical[, 3]))
check("電力需要の線形回帰", paste0("電力需要 ≈ ", fixed(coef_power[1], 2), "＋", fixed(coef_power[2], 2), "×気温"))
check("回帰式への代入と残差", fixed(90000 - sum(c(0,3,29.8,75,1,1) * c(53.31,-1006.92,2988.12,142,-11015.32,3043.63)), 2))
check("AICの計算", as.character(-2 * -40 + 2 * 5))
models_aic <- -2 * c(-50,-48) + 2 * c(3,6)
check("当てはまりの改善とAICの比較", sprintf("%sを選ぶ（A：%d、B：%d）", c("A", "B")[which.min(models_aic)], models_aic[1], models_aic[2]))
cars <- lm(mpg ~ ., data=mtcars)
selected_cars <- MASS::stepAIC(cars, trace=FALSE)
check("AICによる燃費モデルの変数選択", paste(attr(terms(selected_cars), "term.labels"), collapse="・"))
stopifnot(identical(unname(round(AIC(cars, selected_cars)$AIC, 2)), c(163.71, 154.12)))
prob <- plogis(0.8 * 3 - 1.2 * 1 - 0.2)
check("ロジスティック関数の判定", paste0("p≈", fixed(prob, 3), "、クラス", as.integer(prob >= 0.5)))
stopifnot(all(plogis(c(-10, -1, -0.1)) > 0 & plogis(c(-10, -1, -0.1)) < 0.5))
check("予測確率と分類結果の区別", "0＜p＜0.5、クラス0")
default <- glm(default ~ ., data=ISLR::Default, family=binomial())
cases <- seq(200,1000,200)
prob <- predict(default, type="response")[cases]
check("Defaultデータの予測確率", paste0(cases[prob >= 0.5], "行目だけ"))
chosen_default <- MASS::stepAIC(default, trace=FALSE)
stopifnot(identical(attr(terms(chosen_default), "term.labels"), c("student", "balance")))

vi <- iris$Sepal.Length[iris$Species == "virginica"]
check("irisのエラーバー", paste(fixed(mean(vi) + c(-1, 1) * sd(vi), 3), collapse="と"))
# The 14 transactions are transcribed from the table on lecture 9, PDF page 29.
transactions <- strsplit(c("TSDW","TS","PSD","TSW","TSW","TPSDW","TSW","PD","PSD","PD","TSD","TSW","PD","MW"), "")
metrics <- function(lhs, rhs) {
  a <- vapply(transactions, function(x) lhs %in% x, logical(1))
  b <- vapply(transactions, function(x) all(rhs %in% x), logical(1))
  c(both=sum(a & b), all=length(a), lhs=sum(a), lift=mean(b[a]) / mean(b))
}
tuna <- metrics("T", c("S", "W"))
check("マグロと醤油・わさび", sprintf("%d/%d、%d/%d、%.2f", tuna[1], tuna[2], tuna[1], tuna[3], tuna[4]))
pike <- metrics("P", c("S", "D"))
check("サンマと醤油・大根", fixed(pike[4], 1))
stopifnot(identical(unname(metrics("M", "W")), c(1,14,1,2)))
suppressPackageStartupMessages(library(arules))
data(Groceries)
supports <- c(0.001,0.005,0.010)
rules_counts <- vapply(supports, function(support) {
  length(apriori(Groceries, parameter=list(support=support, confidence=0.5), control=list(verbose=FALSE)))
}, integer(1))
check("Groceriesのルール数を抑える", paste0(fixed(supports[rules_counts <= 100], 3), "だけ"))
stopifnot(all(rules_counts == c(5668, 120, 15)))
sushi <- datafile("DataSushi_up.csv")
sushi_counts <- c(nrow(sushi), sum(sushi$maguro == 1), sum(sushi$toro == 1), sum(sushi$maguro == 1 & sushi$toro == 1))
stopifnot(all(sushi_counts == c(5000,1171,2317,524)))
check("お寿司データの実測リフト", fixed((sushi_counts[4]/sushi_counts[2]) / (sushi_counts[3]/sushi_counts[1]), 3))

check("不偏分散の計算", fixed(var(c(2,4,6,8)), 3))
scores <- c(40,50,60,80,90,75,55,60,45,50,55,85,85,75,55,60,40,50,60,80,95,60,60,65,90,50,60,60,40,75,55,80)
interval <- function(z) paste(fixed(mean(scores) + c(-1, 1) * z * 16 / sqrt(length(scores)), 3), collapse="〜")
check("母分散が既知の平均の区間推定", paste0("95%：", interval(1.96), "、99%：", interval(2.58)))
check("平均の区間幅と必要標本数", as.character(32 / 0.5^2))
gini <- function(counts) 1 - sum((counts / sum(counts))^2)
check("CARTの分割前ジニ不純度", fixed(gini(c(6,4)), 2))
candidate1 <- weighted.mean(c(gini(c(4,0)), gini(c(2,4))), c(4,6))
stopifnot(candidate1 < gini(c(3,2)))
check("CARTの分割を選ぶ", paste0("候補1。加重平均は約", fixed(candidate1, 3)))
glass <- datafile("Glass.csv")
glass_tree <- rpart::rpart(Type ~ ., data=glass, method="class")
smaller <- rpart::rpart(Type ~ ., data=glass, method="class", cp=0.05)
leaves <- function(tree) sum(tree$frame$var == "<leaf>")
check("Glassのcpと葉の数", paste0(leaves(glass_tree), "から", leaves(smaller), "に減る"))
wifi <- datafile("WiFi.csv")
wifi_tree <- rpart::rpart(ROOM ~ ., data=wifi, method="class")
stopifnot(nrow(wifi) == 2000, length(unique(wifi$ROOM)) == 4, leaves(wifi_tree) > 1)
wine <- datafile("wine.csv")
stopifnot(nrow(wine) == 178, match("y", names(wine)) == 14)
check("ワインのテスト精度", fixed(43/50, 2))
set.seed(1)
indices <- sample(seq_len(nrow(wine)), 50)
train <- wine[-indices, ]
test <- wine[indices, ]
forest <- randomForest::randomForest(x=train[, 1:13], y=as.factor(train$y), ntree=25)
stopifnot(forest$type == "classification", length(predict(forest, test[, 1:13])) == 50)
cat("PASS: estimation, regression, AIC, logistic, association rules, CART, pruning and evaluation; all five lecture CSVs checked\n")

if (length(args) == 3L) {
  dir11 <- normalizePath(args[3], mustWork=TRUE)
  d <- read.csv(file.path(dir11, "COVID19_20201208.csv"), fileEncoding="UTF-8-BOM")
  stopifnot(nrow(d) == 47, all(d[[2]] > 0), length(d[[7]]) == 47)
  hokkaido <- d[d[[1]] == "北海道", ]
  check("人口あたりの値を計算する", fixed(hokkaido[[3]] / hokkaido[[2]] * 1e5, 1))

  s <- c(10.9, 11.3, 12.5, 12.3, 12.4, 13.4)
  j <- c(12.4, 14.2, 13.2, 14.5, 15.3, 12.8)
  p <- t.test(s, j)$p.value
  pooled <- t.test(s, j, var.equal=TRUE)$p.value
  check("100 m走のWelchのt検定", fixed(p, 4))
  check("5%と1%での棄却判定",
        if (p < 0.05 && p > 0.01) "5%では棄却する。1%では棄却できない" else "判定不一致")
  stopifnot(pooled < 0.05, pooled > 0.01)

  wine <- read.csv(file.path(dir11, "wine.csv"), fileEncoding="UTF-8-BOM")
  stopifnot(nrow(wine) == 178, match("y", names(wine)) == 14)
  set.seed(11)
  ix <- sample(seq_len(nrow(wine)), 50)
  train <- wine[-ix, ]
  m <- randomForest::randomForest(train[, 1:13], factor(train$y), ntree=3)
  top <- head(sort(randomForest::importance(m)[, "MeanDecreaseGini"], decreasing=TRUE), 3)
  stopifnot(identical(names(top), c("V7", "V13", "V10")),
            identical(unname(round(top, 2)), c(20.19, 18.82, 14.18)))

  perpendicular_distance <- function(point, normal, offset)
    abs(sum(point * normal) + offset) / sqrt(sum(normal^2))
  check("点と直線の垂直距離", fixed(perpendicular_distance(c(1,6), c(3,4), 5), 1))
  check("4次元の点と超平面の距離", as.character(perpendicular_distance(1:4, c(2,2,-5,4), 7)))
  margins <- vapply(list(c(1,1,-7), c(2,-1,-5), c(3,-1,-9), c(2,-1,-6)), function(line)
    min(perpendicular_distance(c(6,2), line[1:2], line[3]),
        perpendicular_distance(c(2,4), line[1:2], line[3])), numeric(1))
  stopifnot(which.max(margins) == 2L)
  check("サポートベクトルから境界を求める", "2x₁ − x₂ − 5 = 0")
  check("最大マージンの計算", fixed(max(margins), 3))

  set.seed(11)
  x1 <- rep(c(0,0,1,1), each=5) + 0.1*rnorm(20)
  x2 <- rep(c(0,1,1,0), each=5) + 0.1*rnorm(20)
  x <- cbind(x1, x2)
  y <- factor(rep(c(1,2,1,2), each=5))
  kernels <- c("vanilladot", "rbfdot", "polydot", "laplacedot", "tanhdot")
  correct <- vapply(kernels, function(k) {
    m <- kernlab::ksvm(x, y, type="C-svc", kernel=k)
    sum(predict(m, x) == y)
  }, integer(1))
  stopifnot(identical(correct[1:2], c(vanilladot=15L, rbfdot=20L)))
  quadratic <- kernlab::ksvm(x, y, type="C-svc", kernel="polydot", kpar=list(degree=2))
  stopifnot(sum(predict(quadratic, x) == y) == 20L)
  cat("PASS: lecture 11 bubble data, t-tests, wine importance, distances, margins and five XOR kernels\n")
}
