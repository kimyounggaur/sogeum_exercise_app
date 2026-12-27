소금 양손 3D 1단계(자세 확정) 작업 파일 (2026-12-26, 소금 대화). 기록: 프로젝트의 claude/sogeum-hands-3d-stage1.md
위 폴더의 파일은 첫 계산(2026-12-25) 때 것이고, 이 폴더가 그 뒤를 잇는다. solve.py와 tube.py는 1단계에서 고친 판으로 바꿔 두었다.

국립국악원 교재 사진은 넣지 않았다(공공누리 제4유형). 사진에서 읽은 자리(px)와 거기서 푼 값만 있다.
사진 번호: 3 = 63쪽 연주 자세(1079x1179px), 6 = 64쪽 왼손(829x555), 7 = 64쪽 오른손(819x555). PDF에서 뽑은 그림의 원래 크기 기준이다.

순서
 1. cams.py        사진 세 장의 카메라와 사진 속 소금의 치수를 함께 역산 -> cams.json
 2. fitphoto.py    손 표식점(land.py)으로 공용 손을 사진에 맞춘다(시작값은 첫 계산의 자세)
    icp.py         손 외곽선(contour.py)에 다시 맞춘다 -> icp.json. read_fit.py는 손끝 자리와 방향을 읽는다
 3. final1.py      사진에서 잰 방향을 목표로 여러 출발점에서 푼다
                   전통: CURVE=.42 RIM=1.0 DEEP=2.2 (왼손), RIM=1.0 DEEP=2.2 (오른손). 플라스틱: SG_KIND=pvc CURVE=.42 RIM=1.0 DEEP=2.2
    pick.py        고른 답에 아래팔 방향을 정한다 -> pick_<종류>.json
 4. shapes2.py     손가락 드는 동작과 다른 모양(왼손 엄지, 양손 새끼) -> shapes2_<종류>.json  <- 확정 후보 자세
 5. press.py       관에 닿은 살이 눌려 퍼지는 모양. state.py의 Body.full(손, 드는 정도, 다른 모양)이 눌림까지 넣은 겉면을 준다
 6. verify1.py light|web -q   밀폐, 파고듦, 겹침, 두 손 간격, 움직이는 중간. band.py, facts2.py, cmpdir.py(사진과 마디 방향 차이)
 7. export2.py     화면용 hands.txt (기준 모양 + 더하는 층)
    still2.py      Cycles 그림
플라스틱은 앞에 SG_KIND=pvc를 붙인다.

shapes2_*.json
  L, R: base(모두 막은 자세의 관절 회전 벡터, 도. wrist 포함), matrix(손 묶음 4x4, mm), wrist(굽힘, 옆), arm(손목 -> 팔꿈치 방향),
        lift(손가락마다 든 자세의 관절값. 왼손 약지에는 따라오는 새끼손가락이 들어 있다), pinkyB, thumbB(강사에게 물을 다른 모양)
  왼손은 x를 뒤집은 세계에서 오른손으로 푼 답이다. 정점을 구한 뒤 x의 부호를 바꾸고 삼각형 방향을 뒤집는다.
hands.txt의 층
  <종류><손>p/n/a = 기준 모양. lift0~2 = 손가락 드는 차이, press0~2 = 막을 때 눌린 차이(1.6mm 들면 0), follow = 약지를 따라오는 새끼, pinkyB, thumbB
