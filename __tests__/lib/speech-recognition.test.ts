const mockSpeechModule = {
  isRecognitionAvailable: jest.fn().mockReturnValue(true),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  start: jest.fn(),
  stop: jest.fn(),
  abort: jest.fn(),
};

function loadModuleWithMock(moduleValue: unknown): typeof import('@/lib/speech-recognition') {
  let mod: typeof import('@/lib/speech-recognition') | undefined;
  jest.isolateModules(() => {
    jest.doMock('expo', () => ({
      requireOptionalNativeModule: jest.fn(() => moduleValue),
    }));
    mod = require('@/lib/speech-recognition');
  });
  if (!mod) throw new Error('Module failed to load');
  return mod;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSpeechModule.isRecognitionAvailable.mockReturnValue(true);
  mockSpeechModule.requestPermissionsAsync.mockResolvedValue({ granted: true });
});

describe('speech-recognition (module available)', () => {
  let speechLib: ReturnType<typeof loadModuleWithMock>;

  beforeEach(() => {
    speechLib = loadModuleWithMock(mockSpeechModule);
  });

  describe('isRecognitionAvailable', () => {
    it('should return true when recognition is available', () => {
      expect(speechLib.isRecognitionAvailable()).toBe(true);
      expect(mockSpeechModule.isRecognitionAvailable).toHaveBeenCalled();
    });

    it('should return false when recognition is not available', () => {
      mockSpeechModule.isRecognitionAvailable.mockReturnValue(false);
      expect(speechLib.isRecognitionAvailable()).toBe(false);
    });

    it('should return false when module throws', () => {
      mockSpeechModule.isRecognitionAvailable.mockImplementation(() => {
        throw new Error('fail');
      });
      expect(speechLib.isRecognitionAvailable()).toBe(false);
    });
  });

  describe('requestPermissions', () => {
    it('should return true when granted', async () => {
      const result = await speechLib.requestPermissions();
      expect(result).toBe(true);
      expect(mockSpeechModule.requestPermissionsAsync).toHaveBeenCalled();
    });

    it('should return false when denied', async () => {
      mockSpeechModule.requestPermissionsAsync.mockResolvedValue({ granted: false });
      const result = await speechLib.requestPermissions();
      expect(result).toBe(false);
    });
  });

  describe('startRecognition', () => {
    it('should call SpeechModule.start with options', () => {
      const options = { lang: 'en-US', interimResults: true, addsPunctuation: true };
      speechLib.startRecognition(options);
      expect(mockSpeechModule.start).toHaveBeenCalledWith(options);
    });
  });

  describe('stopRecognition', () => {
    it('should call SpeechModule.stop', () => {
      speechLib.stopRecognition();
      expect(mockSpeechModule.stop).toHaveBeenCalled();
    });
  });

  describe('abortRecognition', () => {
    it('should call SpeechModule.abort', () => {
      speechLib.abortRecognition();
      expect(mockSpeechModule.abort).toHaveBeenCalled();
    });
  });

  describe('getNativeModule', () => {
    it('should return the native module', () => {
      expect(speechLib.getNativeModule()).toBe(mockSpeechModule);
    });
  });

  describe('hasNativeModule', () => {
    it('should return true', () => {
      expect(speechLib.hasNativeModule()).toBe(true);
    });
  });
});

describe('speech-recognition (module null)', () => {
  let speechLib: ReturnType<typeof loadModuleWithMock>;

  beforeEach(() => {
    speechLib = loadModuleWithMock(null);
  });

  it('isRecognitionAvailable returns false', () => {
    expect(speechLib.isRecognitionAvailable()).toBe(false);
  });

  it('requestPermissions returns false', async () => {
    expect(await speechLib.requestPermissions()).toBe(false);
  });

  it('startRecognition does not throw', () => {
    expect(() => speechLib.startRecognition({ lang: 'en-US' })).not.toThrow();
  });

  it('stopRecognition does not throw', () => {
    expect(() => speechLib.stopRecognition()).not.toThrow();
  });

  it('abortRecognition does not throw', () => {
    expect(() => speechLib.abortRecognition()).not.toThrow();
  });

  it('getNativeModule returns null', () => {
    expect(speechLib.getNativeModule()).toBeNull();
  });

  it('hasNativeModule returns false', () => {
    expect(speechLib.hasNativeModule()).toBe(false);
  });
});

describe('pickRecognitionLocale', () => {
  const { pickRecognitionLocale } = loadModuleWithMock(mockSpeechModule);
  const supported = ['de-AT', 'de-DE', 'en-AU', 'en-GB', 'en-US', 'pt-BR', 'pt-PT', 'uk-UA'];

  it('keeps a tag the recogniser supports', () => {
    expect(pickRecognitionLocale(['en-GB', 'uk-UA'], supported)).toBe('en-GB');
  });

  it('falls back to the same language when the region is not supported', () => {
    // English on a phone set to Ukraine: the case that used to fail outright
    expect(pickRecognitionLocale(['en-UA', 'uk-UA'], supported)).toBe('en-US');
    expect(pickRecognitionLocale(['de-CH'], supported)).toBe('de-DE');
  });

  it('takes the first supported region when the language has no home region in the list', () => {
    expect(pickRecognitionLocale(['es-AR'], ['es-US', 'es-MX', 'en-US'])).toBe('es-MX');
  });

  it('moves on to the next device language when the first is not supported at all', () => {
    expect(pickRecognitionLocale(['xx-XX', 'uk-UA'], supported)).toBe('uk-UA');
  });

  it('uses American English when none of the device languages is supported', () => {
    expect(pickRecognitionLocale(['xx-XX'], supported)).toBe('en-US');
  });

  it('uses the device tag as it is when the supported list could not be read', () => {
    expect(pickRecognitionLocale(['en-UA'], [])).toBe('en-UA');
    expect(pickRecognitionLocale([], [])).toBe('en-US');
  });
});

describe('resolveRecognitionLocale', () => {
  it("picks from the recogniser's own list", async () => {
    const lib = loadModuleWithMock({
      ...mockSpeechModule,
      getSupportedLocales: jest.fn().mockResolvedValue({ locales: ['en-US', 'uk-UA'] }),
    });
    await expect(lib.resolveRecognitionLocale(['en-UA'])).resolves.toBe('en-US');
  });

  it('uses the device tag when the list cannot be read', async () => {
    const lib = loadModuleWithMock({
      ...mockSpeechModule,
      getSupportedLocales: jest.fn().mockRejectedValue(new Error('package_not_found')),
    });
    await expect(lib.resolveRecognitionLocale(['en-UA'])).resolves.toBe('en-UA');
  });

  it('uses the device tag when there is no native module', async () => {
    const lib = loadModuleWithMock(null);
    await expect(lib.resolveRecognitionLocale(['en-UA'])).resolves.toBe('en-UA');
  });
});
