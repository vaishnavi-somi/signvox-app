# SignVox

Indian Sign Language in the browser. Works on a computer or a phone, with no server.

- **Text to Sign**: type or speak a sentence, watch it signed, download the video.
- **Match Signs**: record yourself, upload a sign video, and see if both show the same sign.

Your camera and uploaded videos are checked on your own device and are never sent anywhere.

## Run it

On GitHub: Settings, Pages, Deploy from a branch, `main`, `/ (root)`.

On a computer: `python3 -m http.server 8000`, then open http://localhost:8000

## Credits

- Sign videos: [INCLUDE: A Large Scale Dataset for Indian Sign Language Recognition](https://zenodo.org/records/4010759) by Sridhar, Ganesan, Kumar and Khapra, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). One clip per word, cropped, resized and with sound removed.
- Hand and body tracking: [MediaPipe](https://github.com/google-ai-edge/mediapipe), Apache 2.0.
- Font: Bricolage Grotesque, SIL Open Font License.
