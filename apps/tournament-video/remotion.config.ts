import { Config } from '@remotion/cli/config';

// Not the default 3000: that's the server's.
Config.setStudioPort(5192);
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setCodec('h264');
Config.setOverwriteOutput(true);
