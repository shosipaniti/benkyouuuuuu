args <- commandArgs(trailingOnly=TRUE)
if (length(args) != 1L) stop("Run from the repository root: Rscript scripts/check_data_mining_lecture12.R <Rate_Prefectures.csv>")

export <- paste(
  "global.window = {}; require('./data_mining_final_questions.js');",
  "process.stdout.write(JSON.stringify(window.DATA_MINING_FINAL_PREDICTED_QUESTION_DATA.filter(q => q.lecture === 12)));"
)
questions <- jsonlite::fromJSON(paste(system2("node", c("-e", shQuote(export)), stdout=TRUE), collapse="\n"))
stopifnot(nrow(questions) == 14L, identical(questions$number, 1:14),
          all(lengths(questions$images) == 0L), !anyDuplicated(questions$prompt),
          !any(grepl("\\.csv|read\\.csv", questions$prompt)))
check <- function(topic, expected) {
  actual <- questions$answer[questions$topic == topic]
  if (!identical(actual, expected)) stop(topic, ": expected ", expected, ", got ", actual)
}

# The two samples and coordinates come from lecture PDF pages 42-44, 64 and 66.
A <- c(70,65,80,58,69,79,90)
B <- c(68,79,58,57,72,80)
stats <- boxplot(A, B, names=c("A", "B"), plot=FALSE)$stats
check("2群の平均と箱ひげ図の中央値",
      sprintf("平均はAが%d点、Bが%d点。中央値は両方%d点", mean(A), mean(B), stats[3, 1]))
stopifnot(identical(stats[3, ], c(70, 70)))
model <- questions$answer[questions$topic == "右片側Welch検定の仮説とRコード"]
stopifnot(grepl("H₀：μA＝μB\nH₁：μA＞μB", model, fixed=TRUE))
test <- eval(parse(text=tail(strsplit(model, "\n", fixed=TRUE)[[1]], 1)))
stopifnot(grepl("Welch", test$method), identical(test$alternative, "greater"),
          sprintf("%.4f", test$p.value) == "0.2501", test$p.value > 0.05)
check("右片側t検定のp値を読む", "帰無仮説を棄却できず、A学部の母平均が大きいとはいえない")

math <- function(x) gsub("-", "−", x, fixed=TRUE)
c1 <- c(1,0,2,0,3); d1 <- c(0,-1,3,1,2)
check("点の差ベクトル", paste0("(", paste(math(as.character(c1-d1)), collapse=", "), ")"))
d2 <- c(4,-3) - c(-6,7)
check("ユークリッド距離とチェビシェフ距離", sprintf("√%d、%d", sum(d2^2), max(abs(d2))))
check("マンハッタン距離の計算", as.character(sum(abs(c(1,3) - c(5,7)))))
cosine <- function(x,y) sum(x*y)/sqrt(sum(x^2)*sum(y^2))
check("コサイン類似度と向き", paste(math(c(cosine(c(1,3), c(2,6)), cosine(c(1,3), c(-2,-6)))), collapse="、"))

squared_distances <- function(x, weights) rowSums(sweep(weights, 2, x, "-")^2)
five <- rbind(c(1,0,1,0), c(1,1,1,0), c(0,1,0,1), c(0,0,1,1), c(0,0,0,1))
stopifnot(identical(squared_distances(c(1,0,0,0), five), c(1,2,3,3,2)),
          identical(squared_distances(c(1,1,1,1), five), c(2,1,2,2,3)))
check("5候補から最も近い点を選ぶ", "x₁はw₁、x₂はw₂")
four <- rbind(c(2,0,3,0), c(2,1,3,0), c(0,0,2,1), c(0,0,1,1))
distances <- sapply(list(c(2,0,3,1), c(2,0,2,0), c(0,0,1,2)), squared_distances, weights=four)
stopifnot(identical(as.vector(distances), c(1,2,5,8, 1,2,5,6, 12,13,2,1)),
          identical(apply(distances, 2, which.min), c(1L,1L,4L)))
check("2×2のSOMに4次元データを配置する", "AとBが左上、Cが右下")
stopifnot(ncol(scale(iris[, 1:4])) == 4L)

prefectures <- read.csv(args[1], fileEncoding="UTF-8-BOM")
stopifnot(identical(dim(prefectures), c(47L,21L)))
columns <- c("Ａ.農業.林業", "Ｂ.漁業", "Ｇ.情報通信業")
p <- prefectures[match(c("青森県","埼玉県","東京都","長崎県"), prefectures[[1]]), ]
prompt <- questions$prompt[questions$topic == "都道府県データの産業別割合を比べる"]
for (i in seq_len(nrow(p))) {
  line <- paste0(p[[1]][i], "：", paste(sprintf("%.3f", 100*unlist(p[i, columns])), collapse="／"))
  stopifnot(grepl(line, prompt, fixed=TRUE))
}
check("都道府県データの産業別割合を比べる", paste(p[[1]][sapply(p[columns], which.max)], collapse="、"))
code <- questions$answer[questions$topic == "同じSOMで表示する産業を変更する"]
call <- parse(text=code)[[1]]
stopifnot(identical(call[[1]], as.name("levelplot")),
          identical(call[[2]], quote(Ｂ.漁業 ~ x * y)),
          identical(call[["data"]], as.name("japan.som.df")),
          identical(call[["panel"]], as.name("panel.voronoi")))
cat("PASS: lecture 12 Welch test, distances, SOM winners, prefecture values and R plotting syntax\n")

practice_export <- paste(
  "global.window = {}; require('./final_practical_questions.js');",
  "process.stdout.write(JSON.stringify(window.DATA_MINING_FINAL_PRACTICAL_QUESTION_DATA.filter(q => q.lecture === 12)));"
)
questions <- jsonlite::fromJSON(paste(system2("node", c("-e", shQuote(practice_export)), stdout=TRUE), collapse="\n"))
stopifnot(nrow(questions) == 8L)
A <- c(78,84,82,90,76); B <- c(72,75,79,73,81)
code <- questions$answer[questions$topic == "右片側Welch検定のR指定"]
one <- eval(parse(text=code))
both <- t.test(A, B)
stopifnot(identical(one$alternative, "greater"),
          sprintf("%.4f", one$p.value) == "0.0422", sprintf("%.4f", both$p.value) == "0.0845",
          one$p.value < 0.05, both$p.value > 0.05)
check("片側と両側のp値は目的に合わせて読む", "右片側の0.0422を使い、5%で帰無仮説を棄却する")
d <- c(1,5) - c(4,1)
check("三種類の距離を同じ点で比較する", sprintf("L2は%d、L1は%d、L∞は%d",
      sqrt(sum(d^2)), sum(abs(d)), max(abs(d))))
check("直交するベクトルのコサイン類似度", as.character(cosine(c(1,2), c(2,-1))))
w <- rbind(c(2,0,1), c(1,2,0), c(4,1,2), c(0,0,2))
stopifnot(which.min(rowSums(sweep(w, 2, c(3,1,2), "-")^2)) == 3)
check("SOMの勝者ノードを計算する", "左下のw₃")
call <- parse(text=questions$answer[questions$topic == "都道府県SOMのヒートマップで表示列を変える"])[[1]]
stopifnot(identical(call[[2]], quote(Ｂ.漁業 ~ x * y)))
cat("PASS: lecture 12 practical Welch alternatives, distances, SOM winner and heatmap formula\n")
