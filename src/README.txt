2026-12-26: 3단계(전통 소금 GLB)의 파일은 stage3/, 2단계(손톱, 피부, 마디 주름, 아래팔)의 파일은 stage2/, 1단계(자세 확정)의 파일은 stage1/ 폴더에 있다. 각 폴더의 README.txt부터 읽는다. 아래는 첫 계산 때 적은 것이다.

소금 양손 3D 첫 계산 작업 파일 (2026-12-25, 소금 대화). 구상 문서: 프로젝트의 claude/sogeum-hands-3d-concept.md

좌표(mm): x=0 취구 가운데, +x 관 끝(연주자 오른쪽), +y 지공이 난 쪽, +z 연주자 쪽. GLB는 m로 낸다.
왼손은 x를 뒤집은 세계에서 오른손으로 푼 답이다. poses_*.json의 L***도 그렇다(정점을 구한 뒤 x의 부호를 바꾸고 삼각형 방향을 뒤집는다).
이름: L110 = 왼손, 1공 막음 2공 막음 3공 엶. R001 = 오른손, 4공 엶 5공 엶 6공 막음.
pose는 공용 손 v1의 관절 회전 벡터(도), matrix는 손 묶음을 놓는 4x4(mm). 손목 회전까지 들어 있다.

입력
- 공용 손 v1(아티팩트 slug d5c5812c-6c7a-40f4-8a7c-af40f6b52990의 share/): light와 web GLB를 하모니카 작업의 dump_hand.mjs로 풀어 hand/light, hand/web에 둔다
- handmodel.py: 아티팩트 slug 54c97d08-bc2b-4cee-a4d1-53881ad91003의 src/glb/handmodel.py.txt
- 피부 그림: slug 3716283a-a1d6-4c77-a9c9-32bf9f17c0cc의 skin-calm-*.jpg, skin-ort-1k.jpg
- profile.json: 국립국악원 도면(그림 2)의 외곽선에서 읽은 관 굵기. profile.npy로 바꿔 쓴다
경로는 /home/claude/work/sg/ 아래로 적혀 있다(오래 남지 않을 수 있다).

순서
  python3 profile.py -> tube.py(형상) -> base.py trad (또는 pvc) (모두 막은 자세, 약 3초) -> shapes_solve.py trad (손 모양 13가지, 1초) -> wrist2.py trad (아래팔 방향) -> facts.py (모든 값 재기)
  python3 mk_tube.py; bamboo.py (블렌더 bpy로 악기와 대나무 그림) -> still.py 이름 111 111 hero,p6,p7,front 1600 1000 40 (Cycles) -> export_view.py (화면용 hands.txt)
  필요한 것: numpy scipy trimesh embreex rtree bpy playwright, npm meshoptimizer three@0.170

알게 된 것
- 처음부터 모든 조건을 주면 풀리지 않는다. 자리와 방향 -> 느슨한 겹침 -> 지공 밀폐 순서로 세 번 푼다.
- 왼손 새끼손가락에 자리를 주지 않으면 관 아래로 내려간 답이 나온다. 국악원 사진 6처럼 관 위 맞은편에 두는 조건(pinkyAt)이 필요하다.
- 손바닥을 고정하면 손가락마다 따로 든 차이를 더해도 따로 푼 모양과 0.27mm 안에서 같다(deltas.py). 그래서 앱에는 기준 자세와 손가락 6개의 차이만 있으면 된다.
- 지공 8mm를 막으려면 살이 0.8~1.4mm 눌려야 한다. GLB에는 눌린 손끝 모양을 따로 넣어야 한다.
