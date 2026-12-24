#!/usr/bin/env bash
# Checks, on staging, what would hurt most in production: who can open what,
# and the judge with a real submission. Needs the data from reset.sh.
#
#   scripts/hom/smoke.sh [base url]
set -Eeuo pipefail
API="${1:-http://127.0.0.1:8089}/ascend/api/v1"
failed=0
command -v jq >/dev/null || jq() { docker run -i --rm ghcr.io/jqlang/jq:1.7.1 "$@"; }

as() { # person method path [body]
  curl -sS -m 20 -X "$2" -b "ascend_as=$1%40example.com" -H 'Content-Type: application/json' ${4:+-d "$4"} "$API$3"
}
code() { curl -sS -m 20 -o /dev/null -w '%{http_code}' -b "ascend_as=$1%40example.com" "$API$2"; }
check() { # what wanted got
  if [ "$2" = "$3" ]; then echo "ok    $1"; else
    echo "::error::$1: wanted $2, got $3"
    failed=1
  fi
}

outline=$(as professor GET /courses/teste-assinatura)
lesson() { jq -r --argjson n "$1" '.outline[$n].id' <<<"$outline"; }
free=$(lesson 0) paid=$(lesson 1) draft=$(lesson 3)
at=/courses/teste-assinatura/lessons

check "only the portal may frame the site" "frame-ancestors 'self'" "$(curl -sSI -m 20 "${API%/ascend*}/" | tr -d '\r' | sed -n 's/^content-security-policy: //Ip')"
page=$(curl -sS -m 20 "${API%/ascend/api/v1}/ascend/cursos/programacao-do-zero/aulas/o-que-um-computador-faz")
check "a copied address opens the site, as staging" 1 "$(grep -c 'ascend-env" content="hom"' <<<"$page")"
nobody() { curl -sS -m 20 -o /dev/null -w '%{http_code}' -b ascend_as=ninguem "$API$1"; }
check "without signing in, the course page opens" 200 "$(nobody /courses/teste-assinatura)"
check "a draft course doesn't" 404 "$(nobody /courses/teste-rascunho)"
check "nor does its free lesson" 401 "$(nobody "$at/$free")"
check "nor the challenges" 401 "$(nobody /challenges)"
check "visitor opens the free lesson" 200 "$(code visitante "$at/$free")"
check "visitor is kept out of a paid lesson" 403 "$(code visitante "$at/$paid")"
check "subscriber opens a paid lesson" 200 "$(code assinante "$at/$paid")"
check "last day still counts" 200 "$(code vence-hoje "$at/$paid")"
check "the day after doesn't" 403 "$(code vencido-ontem "$at/$paid")"
check "nobody opens a draft lesson" 404 "$(code assinante "$at/$draft")"
check "nobody sees a draft course" 404 "$(code assinante /courses/teste-rascunho)"
check "one-time buyer has the course" true "$(as comprou-uma-vez GET /courses/teste-compra-unica | jq .open)"
check "mentee sees the recordings" true "$(as mentorado GET /auth/me | jq .sees_recordings)"
check "visitor doesn't" false "$(as visitante GET /auth/me | jq .sees_recordings)"
check "students are kept out of the classes" 403 "$(code assinante /classes)"

zero=/courses/programacao-do-zero/lessons/o-que-um-computador-faz
check "a quiz doesn't give its answer away" null "$(as professor GET "$zero" | jq -c '.quiz[1].answer')"
check "a quiz refuses a wrong answer" false "$(as professor POST "$zero/quiz/resultado" '{"answer":["24"]}' | jq .correct)"
check "a quiz accepts the right order" true "$(as professor POST "$zero/quiz/sabao" '{"answer":["preco","total","troco","mostre"]}' | jq .correct)"

challenge=$(as professor GET "$at/$paid" | jq -r '.items[] | select(.title | test("soma")) | .ref')
exclusive=$(as professor GET "$at/$paid" | jq -r '.items[] | select(.course_only) | .ref')
check "course-only challenge is hidden" 404 "$(code visitante "/challenges/$exclusive")"

judge() { # language code
  local id status=pending
  id=$(as professor POST "/challenges/$challenge/submissions" "$(jq -nc --arg l "$1" --arg c "$2" '{language: $l, source_code: $c}')" | jq -r .submission_id)
  for _ in $(seq 40); do
    status=$(as professor GET "/submissions/$id" | jq -r .status)
    case $status in pending | running | null) sleep 1 ;; *) break ;; esac
  done
  echo "$status ($(as professor GET "/submissions/$id" | jq -r .exec_time_ms) ms)" >&2
  echo "$status"
}
check "judge accepts Python" accepted "$(judge python 'print(int(input()) + int(input()))')"
check "judge refuses a wrong answer" wrong_answer "$(judge python 'print(0)')"
check "judge accepts C#" accepted "$(judge csharp 'using System; class P { static void Main() { Console.WriteLine(int.Parse(Console.ReadLine()) + int.Parse(Console.ReadLine())); } }')"
check "judge accepts Go" accepted "$(judge go 'package main

import "fmt"

func main() { var a, b int; fmt.Scan(&a, &b); fmt.Println(a + b) }')"
check "judge accepts C++" accepted "$(judge cpp '#include <iostream>
int main() { int a, b; std::cin >> a >> b; std::cout << a + b; }')"
check "judge accepts JavaScript" accepted "$(judge javascript 'const [a, b] = require("fs").readFileSync(0, "utf8").split("\n").map(Number); console.log(a + b)')"
check "judge explains a compile error" compile_error "$(judge go 'package main
func main() { x }')"
check "judge stops an endless loop" time_limit_exceeded "$(judge cpp 'int main() { volatile int x = 0; while (true) x = x + 1; }')"

exit "$failed"
